# Règles de l'agent : tri et compréhension des feedbacks clients

Ce document décrit ce que l'agent analyse aujourd'hui, ce qu'il ignore volontairement, et ce qu'il reste à ajouter.

Principe général : **le LLM extrait des informations, le code décide.** Les décisions qui engagent (un bug est-il critique ? combien de clients demandent cette évolution ?) sont prises par des règles explicites et testées, pas par le modèle.

---

## 1. Ce qui est en place

### 1.1 Réception des feedbacks

| Canal | Mode | Détails |
| --- | --- | --- |
| Email | Gmail en IMAP, toutes les minutes tant que l'onglet Issues est ouvert | Seuls les mails adressés à l'alias `+thiga` ; la conversation citée sous une réponse est retirée |
| Trustpilot | Webhook `POST /api/webhooks/trustpilot` | Format officiel `service-review-created` ; les suppressions d'avis sont ignorées |
| Gorgias | Webhook `POST /api/webhooks/gorgias` | Corps défini dans l'intégration HTTP de Gorgias (voir README) |

- Chaque message est stocké **brut** dans `feedbacks`, une seule fois (même source + même id = doublon ignoré).
- Le contenu d'origine est conservé (`raw`, `source_url`) pour la traçabilité.

### 1.2 Tri (en direct)

**Quand :** juste après l'arrivée d'un webhook ou d'une simulation, et toutes les minutes depuis l'onglet Issues, pour rattraper ce qui aurait échoué.

**Comment :** un seul appel au LLM trie **jusqu'à 20 feedbacks** à la fois (3 lots maximum par passage). Le prompt et le catalogue sont donc envoyés une fois par lot, pas une fois par message.

**Ce que le modèle remplit pour chaque feedback :**

| Champ | Question |
| --- | --- |
| `isBug` | Signale-t-il un dysfonctionnement actuel ? Une fonctionnalité absente ou une question d'utilisation ne sont pas des bugs. |
| `isFeatureRequest` | Demande-t-il une fonctionnalité nouvelle ou une amélioration ? Un message peut être **à la fois** un bug et une demande. |
| `bugSummary` | Le bug en une phrase courte. |
| `moduleId` / `featureId` | Le module et la fonctionnalité touchés, pris dans le catalogue de Configuration. |
| `isBlocking` | Des utilisateurs ne peuvent-ils plus travailler ? (page blanche, connexion ou paiement impossible, perte de données) |

**Ce que le code vérifie ensuite** (`app/issues/_lib/triage-rules.ts`) :
- les ids de module et de fonctionnalité doivent exister dans le catalogue, sinon ils sont ignorés ;
- le module est déduit de la fonctionnalité quand elle est connue ;
- un message qui n'est pas un bug ne garde aucun champ de bug.

**Règle « bug critique »**, décidée par le code :

> critique = **bloquant** OU criticité de la fonctionnalité concernée (à défaut, du module) **≥ seuil**

- Seuil par défaut : **8**, réglable avec `BUG_CRITICAL_THRESHOLD` (6 = « criticité > 5 »).
- La raison est conservée (`blocking` ou `criticity`) et affichée dans l'alerte.

**Alertes Slack `#dev`** pour les bugs critiques :
- **une alerte par module et par heure** : les signalements suivants sont rattachés à la première alerte (`alert_grouped_with`) au lieu d'inonder le canal ;
- si Slack ne répond pas, l'alerte est retentée au passage suivant ;
- les bugs triés il y a plus de 24 h ne déclenchent pas d'alerte (par exemple quand Slack est configuré après coup) ;
- le message contient le résumé, la raison de la criticité, la fonctionnalité, le canal, le client, un extrait et un lien vers l'original.

**Sans clé LLM :** un tri par mots-clés en français prend le relais, pour la démo uniquement.

### 1.3 Analyse des demandes en Évolutions (au bouton ou deux fois par jour)

**Quand :** bouton « Lancer l'analyse », ou cron à 6 h et 13 h UTC (`vercel.json`).

**Comment :** seules les demandes **pas encore analysées** sont envoyées au LLM, par lots de 20. Chaque lot fait **deux appels** (`app/evolutions/_lib/analysis-llm.ts`), chacun enregistré dans `llm_calls` et visible dans l'onglet Coûts.

1. **Regroupement** (usage `grouping`), avec le catalogue et la liste des Évolutions existantes. Pour chaque besoin, le modèle :
   - **rattache** les demandes à une Évolution existante qui exprime le même besoin, ou en **crée** une ;
   - cite l'**extrait** de chaque message qui justifie le rattachement (un message peut nourrir plusieurs Évolutions) ;
   - classe l'Évolution : `new_feature`, `improvement` (améliore une fonctionnalité du catalogue) ou `already_exists` (le catalogue la couvre déjà : un problème de visibilité, pas de développement) ;
   - écrit un **résumé synthétique** du besoin, sa **confiance dans le regroupement** (sûr, probable, à vérifier) et les **différences** entre les demandes regroupées.
2. **RICE** (usage `rice`), sur les seuls besoins trouvés : leurs extraits, le début de chaque message et jusqu'à 10 extraits des demandes déjà rattachées. Le modèle juge **chaque nouvelle demande séparément** : clarté, gravité (bloquant, contournement coûteux, contournement léger, confort, non précisé), coût du contournement (aucun, quelques minutes, des heures par semaine, autre outil ou erreurs), fréquence (quotidienne, hebdo, mensuelle, occasionnelle, non précisée), portée (une personne, un rôle, une équipe, toute l'organisation, non précisée) et enjeu commercial (aucun, attente longue, risque de départ, contrat bloqué). Le code combine les demandes de l'évolution, anciennes et nouvelles : la gravité la plus sérieuse, le coût le plus élevé, la fréquence médiane, la portée la plus large, l'enjeu le plus fort (`combineRequestSignals`, gardés sur `evolution_feedbacks.signals`). L'impact est calculé à partir de cette synthèse (en cas d'égalité sur la fréquence, la plus haute est prise) : voir 1.4 quater. Impact et confiance sont recalculés à l'affichage avec les règles en vigueur. Le modèle répond aussi sur l'accord entre les demandes et propose l'**Effort** (XS à XL), avec une justification. Un besoin oublié par cet appel reçoit des signaux non précisés, signalés « à vérifier » (sa confiance tombe donc à 50 %).

Chaque appel a son modèle : `GROUPING_MODEL` et `RICE_MODEL` (`lib/llm.ts`), par défaut celui de `GROQ_MODEL`. Si l'un des deux échoue, le lot n'est pas écrit et ses demandes restent à analyser.

L'historique n'est jamais relu : le coût de chaque analyse dépend seulement du nombre de nouvelles demandes.

**Ce que le code vérifie** (`app/evolutions/_lib/analysis-plan.ts`) :
- chaque id renvoyé (feedback, Évolution, module, fonctionnalité) doit exister ;
- les valeurs RICE sont ramenées sur les échelles autorisées (Impact 0,25 à 3 ; Confiance 50, 80 ou 100 % ; Effort 0,5 à 8 semaines) ;
- une citation absente du message d'origine est remplacée par le début du message ;
- deux propositions avec le même titre sont fusionnées (la confiance de regroupement la plus basse est gardée) ;
- les corrections du PO restent en place aux analyses suivantes, sauf si l'IA change d'avis (voir 1.4 sexies) ;
- une demande que le modèle n'a rattachée à rien est quand même marquée comme analysée, pour ne pas boucler.

**Calculé par le code, jamais par le LLM** (`app/evolutions/_lib/rice.ts`) :
- le nombre de demandes, qui donne le **Reach** par défaut ;
- la fréquence sur 7 et 30 jours, et la **tendance** (30 derniers jours contre les 30 précédents) ;
- la répartition par canal, la note Trustpilot moyenne et la date de la dernière demande ;
- le **score RICE** = Reach × Impact × Confiance ÷ Effort, et la zone de la matrice (quick win, gros chantier, petit plus, à éviter).

**Coût :** chaque analyse est enregistrée dans `analysis_runs`, avec le modèle, le nombre de demandes traitées et les **tokens consommés**.

### 1.4 Règles ajoutées par l'équipe (onglet Agent)

L'onglet **Agent** permet au PO et au service client d'affiner l'agent sans toucher au code :

- **Tri, règles appliquées par le code** : seuil de criticité, modules dont tout bug est critique, mots-clés qui rendent un bug bloquant (accents et majuscules ignorés). Ce sont elles qui décident ce qui part dans `#dev`.
- **Tri et Analyse, consignes en texte libre** : ajoutées à la fin du prompt système, 20 au maximum par onglet et 3 000 caractères au total, car elles sont envoyées à chaque appel.
- **Traçabilité** : chaque feedback trié et chaque analyse gardent la version des règles utilisée, et le contenu de chaque version est conservé.
- **Mesure** : le bouton « Tester sur les 68 feedbacks de démo » rejoue le tri avec les règles en vigueur et compare au test précédent.
- Les règles s'appliquent aux nouveaux feedbacks et aux nouvelles analyses, pas à l'historique.

### 1.4 bis Priorisation : formule, criticité, premium et stratégie

Le LLM propose impact, confiance et effort ; **le score est calculé par le code**, à chaque affichage, avec la formule enregistrée dans Agent → Analyse :

`score = Reach^a × Impact^b × Confiance^c × Criticité^d × Alignement^e ÷ Effort^f`

- Les poids sont des **exposants** (Off, 0,5, 1, 1,5, 2). Multiplier par une constante ne changerait pas le classement. Par défaut : RICE classique (criticité et alignement sur Off).
- **Criticité** : celle de la fonctionnalité concernée dans Configuration → Produit, sinon celle du module, divisée par 5 (une criticité de 5 est neutre). Inconnue = neutre. Le LLM a pour consigne de ne pas l'intégrer à l'impact, pour ne pas la compter deux fois.
- **Clients premium** : une demande envoyée depuis un domaine premium (Configuration → Stratégie) compte N fois dans le Reach. Reconnu sur les emails et Gorgias, pas sur Trustpilot. Un Reach saisi à la main par le PO n'est pas repondéré.
- **Alignement stratégique** : un appel LLM séparé, léger (titre et résumé des évolutions, 40 par appel), classe chaque évolution à étudier ou acceptée en alignée / neutre / hors stratégie, avec une phrase qui cite la stratégie. Il tourne après chaque analyse, et juste après l'enregistrement d'une nouvelle stratégie. Chaque évolution garde la version du texte sur laquelle elle a été jugée : changer la stratégie relance le classement. Le code applique le coefficient choisi (par défaut ×1,5 / ×1 / ×0,7). Sans LLM : rapprochement par mots communs, les phrases « pas une priorité », « plus tard »… donnent « hors stratégie ».

### 1.4 ter Rédaction des user stories (onglet User stories)

Deux appels par évolution acceptée, lancés à l'acceptation (après la réponse) ou au bouton : la rédaction, puis une relecture (désactivable). Modèle : `openai/gpt-oss-120b` sur Groq (`STORY_MODEL`), raisonnement « medium », avec le modèle par défaut en secours.

L'agent reçoit l'évolution, 15 messages clients au plus (avec le domaine de l'entreprise, jamais l'adresse email), la stratégie et les personas. Il déduit qui a vraiment le besoin, choisit le persona (ou en nomme un nouveau), et rédige « En tant que… je veux pouvoir… afin de… », « À cet effet : … » et les rubriques choisies par l'équipe dans Agent → User stories : contexte, périmètre et hors périmètre, critères d'acceptation (un comportement testable chacun, sans doublon), exigences non fonctionnelles, mesure du succès, questions ouvertes. Il imite les **stories exemplaires** de l'équipe (deux par défaut, modifiables, trois au plus), pour le format et le niveau de détail. La **relecture** vérifie ensuite une checklist (persona précis, critères sans doublon, droits et cas d'erreur couverts, hors périmètre, aucun chiffre inventé) et renvoie la version corrigée ; si elle échoue, le brouillon est gardé. Le besoin reste formulé sans solution. Si les messages ne donnent qu'une solution, la story est marquée « À creuser » avec les questions à poser aux clients.

**Une évolution = un besoin = une story** : l'agent choisit le persona principal ; un besoin nettement différent repéré dans les demandes est listé à part (« à traiter à part ») au lieu de produire une autre story. Le code rattache le persona par id ou par nom proche, ajoute la complexité (reprise de l'effort de l'évolution) et met le tout en un texte que le PO modifie librement. Réécrire remplace les stories, après confirmation si elles ont été modifiées.

### 1.4 quater Impact et confiance calculés, mesurés face à un jeu de référence

Le LLM ne choisit plus l'impact ni la confiance. Il répond à des questions factuelles sur les messages, et le code en déduit les valeurs (`app/evolutions/_lib/rice-signals.ts`) :

- **Impact = la douleur côté utilisateur** : bloquant → Fort, contournement → Moyen, confort → Faible ; usage quotidien +1 cran, hebdomadaire ou mensuel 0, occasionnel −1 ; une seule personne concernée chez le client −1 ; un contournement qui coûte des heures par semaine (ou un autre outil, des erreurs) +1 ; un risque de départ ou un contrat bloqué +1. Si les messages ne disent rien du blocage, de la fréquence ou de la portée, le LLM répond « non précisé » (`unknown`) au lieu de deviner : le code prend alors une valeur neutre (blocage non précisé → Moyen, pas de cran en plus ou en moins). La valeur pour l'entreprise (criticité, alignement) reste un facteur séparé de la formule, pour ne pas la compter deux fois.
- **Confiance** : clarté du besoin (explicite 2, en partie 1, solution seulement 0 ; jugée demande par demande et gardée sur le lien `evolution_feedbacks.clarity`, l'évolution prend la **meilleure** de toutes ses demandes, anciennes et nouvelles : il suffit qu'un client explique son problème pour qu'on le comprenne) + concordance des demandes (2/1/0) + entreprises distinctes (1 → 0, 2 → 1, 3+ → 2). 5–6 points → 100 %, 3–4 → 80 %, sinon 50 %. Puis **un cran de moins par signal d'impact non précisé** (l'impact a été estimé sur des valeurs neutres), jamais sous 50 %. Le détail de l'évolution affiche le nombre de signaux non précisés. Sans LLM, les besoins hors du jeu de démo ont leurs trois signaux non précisés.
- **Effort** : toujours estimé par le LLM (taille XS à XL), faute d'accès au code.

Le jeu de référence est enregistré en base (`golden_evolutions`, `golden_feedbacks`) et se modifie dans Qualité → Jeu de référence : ajout, modification, suppression des évolutions de référence (signaux et effort attendus) et des feedbacks annotés (bug et demandes attendus). Tables vides = chargement des données de démo (13 évolutions, 68 feedbacks). `npm run eval:rice -- --runs 5` rejoue l'analyse plusieurs fois et mesure, par valeur : la part juste, à un cran, l'écart moyen et la stabilité d'un essai à l'autre. l'onglet Qualité (mode Dev) affiche ces écarts besoin par besoin, et, en production, la part des valeurs corrigées par le PO.

### 1.4 quinquies Suivi des coûts LLM (onglet Coûts)

Tous les appels aux modèles passent par `trackLlm` (`lib/llm-usage.ts`), un décorateur autour de l'appel : il mesure la durée, lit les tokens (entrée, dont cache, et sortie) et enregistre une ligne dans `llm_calls` (usage, modèle, début, fin, durée, tokens, succès ou échec avec le message d'erreur, `items` = feedbacks ou évolutions traités). L'enregistrement ne fait jamais échouer l'appel. Une analyse en enregistre deux par lot : `grouping` puis `rice`. `withLlmScope` réétiquette les appels faits pendant une évaluation (`eval_triage`, `eval_analysis`, `eval_rice`) pour ne pas les mélanger au coût réel.

Le coût n'est pas stocké : il est calculé à l'affichage avec la grille en dur de `lib/llm-pricing.ts` ($ par million de tokens, prix du cache compris). L'onglet Coûts montre le total, le coût par jour, par usage avec le coût unitaire (par feedback trié, par story…), par modèle, et les derniers appels.

### 1.4 sexies Corrections du PO, gardées pour un fine-tuning

Le PO corrige les **valeurs finales** : reach, impact, confiance, effort et alignement avec la stratégie. Derrière un bouton discret « A/B » (test pour un futur fine-tuning), il peut à la place corriger les **signaux** lus par l'agent (blocage, fréquence, portée, clarté, accord) : impact et confiance sont alors recalculés, sauf s'ils ont été corrigés directement, ce qui l'emporte. Le journal distingue les deux par le champ corrigé (`impact` / `confidence` contre les signaux).

- **Les deux versions sont gardées** : `ai_rice_signals` et `ai_effort_size` (dernière proposition de l'IA, mise à jour à chaque analyse), `rice_signals` et `rice_effort` (valeurs en vigueur), `po_overrides` (les corrections, chacune avec la valeur de l'IA qu'elle remplaçait).
- **À chaque nouvelle analyse**, pour chaque valeur corrigée (`app/evolutions/_lib/corrections.ts`) :
  - l'IA propose la même chose qu'au moment de la correction → rien ne change ;
  - l'IA propose maintenant la valeur du PO → la correction disparaît, la valeur repasse à l'IA ;
  - l'IA propose autre chose → la valeur du PO reste en vigueur, mais passe **« à revoir »** (`po_to_review`) : le détail affiche les deux valeurs avec « Garder la mienne » / « Prendre celle de l'agent », la carte et la bulle de la matrice le signalent.
- **L'alignement** suit la même règle, mais l'agent le rejuge à chaque nouvelle stratégie (pas à chaque analyse) : `strategic_fit` reste son avis, la correction du PO est dans `po_overrides.alignment`. Le journal garde aussi le texte de la stratégie de ce moment-là (`rice_corrections.strategy`).
- **Journal `rice_corrections`**, jamais modifié : chaque décision du PO (correction, retour à l'agent, garder, prendre celle de l'agent, et les corrections effacées parce que l'IA est d'accord), avec la valeur de l'IA, l'ancienne et la nouvelle, et une copie de ce que l'IA avait en main (signaux, effort, justification, demandes rattachées, analyse, modèle, version des règles). Avec les évolutions acceptées sans correction (exemples positifs), c'est la matière d'un futur fine-tuning.

### 1.5 Ce qui est volontairement ignoré

| Signal | Pourquoi |
| --- | --- |
| Ponctuation (« !!! »), majuscules, ton en colère | Le ton ne mesure pas la gravité : un client poli bloqué sur sa facturation est plus urgent qu'un client furieux pour une couleur. C'est aussi facile à contourner, et ça varie selon les personnes et les cultures. |
| Analyse de sentiment | Pas encore en place (voir 2.2). |
| Note Trustpilot dans le score | Affichée, mais n'entre pas dans le RICE. |

### 1.6 Limites connues

- **Un seul bug par message** : si un message décrit deux bugs distincts, seul le principal est enregistré.
- **Pas de regroupement des bugs** au-delà des alertes : dix signalements de la même panne donnent dix lignes dans Issues.
- **L'effort est estimé sans accès au code** : c'est une proposition, que le PO ou l'équipe technique corrige.
- **Le regroupement par LLM n'est pas parfait** : le PO le corrige en scindant ou en fusionnant des Évolutions (voir 2.5).
- **Pas d'authentification** : les Server Actions et les webhooks sont publics (les webhooks sont protégés par `FEEDBACK_WEBHOOK_SECRET`).

### 1.7 Comment on le mesure

- `npm run eval:triage` fait tourner le tri sur les **68 feedbacks annotés** de `simulated-data.ts`. Il affiche la précision (bug, demande, critique, module), les erreurs et les tokens consommés.
- `npm run eval` (ou Qualité → Évaluations) fait tourner **le regroupement et le RICE** sur le jeu de référence, 3 fois par défaut, et range le résultat sous un **numéro de version**. La version est l'empreinte des modèles, des prompts, des schémas zod, des règles de calcul (`RULES_VERSION`), du catalogue et du jeu de référence. Cinq taux d'erreur : Regroupement, Reach, Impact, Confiance, Effort. Pour Impact, Confiance et Effort, une valeur à un cran de la référence compte pour moitié, et seuls les besoins trouvés comptent (un besoin mal regroupé pèse déjà sur Regroupement et Reach). Le graphique montre la moyenne et l'écart min–max entre les essais.
- Un changement des **seules règles de calcul** se mesure sans LLM : « Rejouer » recalcule les réponses gardées d'une évaluation avec le calcul actuel. L'impact et la confiance attendus sont des valeurs figées du jeu de référence, pas un calcul : sinon un changement de règle déplacerait aussi la référence.
- Les tests (`npm test`, rangés dans `tests/unit`, `tests/scenarios`, `tests/evals`, voir `tests/README.md`) couvrent la règle « critique », les vérifications de l'analyse, le calcul RICE et des fréquences, et le regroupement des données de démo.

---

## 2. Ce qu'il faut ajouter

Classé par priorité. Le coût indiqué est le coût LLM supplémentaire.

### 2.1 Risque de départ client (churn) · priorité haute · coût quasi nul

- Détecter « on va résilier », « critère pour notre renouvellement », « on regarde la concurrence ».
- Deux champs de plus dans le même appel de tri : `churnRisk` (booléen) et `churnQuote` (l'extrait).
- Affiché en badge sur le bug ou l'Évolution, et utilisé comme argument pour l'Impact.
- C'est le signal le plus utile au PO, bien plus que la colère.

### 2.2 Sentiment · priorité moyenne · coût quasi nul

- Trois valeurs (`negative`, `neutral`, `positive`) plutôt qu'un score à virgule, peu fiable avec un petit modèle.
- **Affichage et tendances seulement** (« les avis sur le Gantt se dégradent-ils ? ») : il n'entre ni dans la règle « critique » ni dans le RICE.

### 2.3 Nombre d'utilisateurs touchés · priorité haute · coût quasi nul

- Extraire le nombre quand le message le donne (« 45 personnes bloquées »).
- Utilisable dans la règle « critique » (par exemple : critique si au moins 10 personnes sont bloquées) et comme Reach proposé.

### 2.4 Regrouper les bugs · priorité haute

- Une table `bugs`, liée aux feedbacks comme les Évolutions, pour qu'une même panne signalée dix fois ne fasse qu'un bug avec dix signalements.
- Permet aussi plusieurs bugs par message.
- Le statut traité / non traité de l'onglet Issues s'appliquerait au bug, et non à chaque message.

### 2.5 Corriger le regroupement des Évolutions · fait

- Matrice → **Scinder** : le PO choisit une bulle, glisse des demandes vers une nouvelle évolution (titre, description). RICE, signaux, corrections, module et alignement sont copiés ; impact et confiance suivent ensuite les signaux propres des demandes déplacées.
- Matrice → **Fusionner** : le PO choisit deux bulles ; la première est gardée (« Inverser » pour changer), elle reçoit les demandes et le journal des corrections RICE de la seconde, qui disparaît. Toutes les valeurs se modifient dans la fenêtre et l'emportent sur le recalcul.
- Seulement sur les évolutions **à étudier** (une évolution acceptée a déjà ses user stories).
- **Recalculer le RICE** : l'appel RICE seul, une fois pour les évolutions concernées (`app/evolutions/_lib/regroup.ts`), compté dans Coûts et journalisé comme une analyse `po_regroup`, qui n'apparaît pas comme « dernière analyse ».
- **Journal `grouping_corrections`** : chaque scission ou fusion, avec ce que l'agent avait regroupé (demandes, titre, modèle) et ce que le PO en a fait. Ce sont les erreurs de regroupement, pour un futur fine-tuning.

### 2.6 Valeur du client · priorité moyenne

- Relier les feedbacks aux comptes clients (plan, nombre de sièges, chiffre d'affaires) pour pondérer le Reach et la criticité : une demande de 3 clients Entreprise ne pèse pas comme 3 comptes gratuits.

### 2.7 Effort à partir du code · priorité basse

1. **Aujourd'hui** : sans le code, proposé par l'agent et corrigé par l'équipe.
2. **Carte du code** : analyser le repo une seule fois pour résumer chaque module (dossiers, taille, dépendances), puis estimer à partir de ce résumé. Quelques milliers de tokens par estimation.
3. **Recherche ciblée à la demande** : un bouton « Estimer avec le code » qui lit les quelques fichiers concernés via l'API GitHub. Quelques dizaines de milliers de tokens par estimation, donc au clic seulement.

### 2.8 Mesurer l'analyse comme le tri · fait

- **Fait** : `npm run eval` et Qualité → Évaluations (voir 1.7).

### 2.9 Production · avant tout déploiement réel

- **Authentification** (Supabase Auth) et vérification de l'utilisateur dans chaque Server Action, puis passage au client Supabase de l'utilisateur pour que les règles RLS s'appliquent.
- **RGPD** : les feedbacks contiennent des noms et des emails de clients. Prévoir une durée de conservation, par exemple une anonymisation après 12 mois.
- **Limiter les appels** aux webhooks et au LLM, pour protéger le quota.
