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
| `isFeatureRequest` | Demande-t-il une fonctionnalité nouvelle ou une amélioration ? « Avez-vous… ? », « est-ce prévu ? » sur une fonctionnalité sont des demandes. |
| `isUsageQuestion` | Demande-t-il comment utiliser le produit (« comment faire… ? », « où trouver… ? »), ou pose-t-il une question sur le compte, les factures, l'abonnement ? |
| `isOpinion` | Donne-t-il un avis général sur le produit ou le service (satisfaction, compliment, déception, prix, support) ? Un bug ou une demande seuls ne sont pas un avis. |
| `churnRisk` / `churnSignal` | Le client dit-il ou laisse-t-il clairement entendre qu'il pourrait partir (résilier, ne pas renouveler, passer à un concurrent, « indispensable pour garder l'outil ») ? Si oui, les mots du message qui le montrent. Quitter un autre outil pour nous, ou la simple irritation, ne comptent pas. |

Les quatre natures (bug, demande, question d'usage, avis) **s'additionnent** : un message peut être à la fois un bug, une demande et un avis. Il apparaît alors dans chacun des onglets de Feedbacks (Demandes, Bugs, Bugs critiques, Questions d'usage, Avis) ; « Autres » garde ce qui n'a aucune nature. Le risque de churn est un badge rouge, avec la phrase du client.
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
- **une alerte par bug, pas par message** : un bug attend **5 minutes** après son tri d'autres signalements du même problème, puis les bugs sont regroupés en sujets et chaque sujet critique fait **une seule alerte**, avec le nombre de signalements et de clients ;
- les signalements suivants d'un sujet alerté depuis moins de 24 h rejoignent cette alerte (`alert_grouped_with`), sans nouveau message ;
- le passage toutes les minutes est fait par Supabase (`pg_cron`, `/api/cron/bugs`), le plan gratuit de Vercel n'autorisant qu'un cron par jour ;
- si Slack ne répond pas, l'alerte est retentée au passage suivant ;
- les bugs triés il y a plus de 24 h ne déclenchent pas d'alerte (par exemple quand Slack est configuré après coup) ;
- le message contient le résumé, la raison de la criticité, la fonctionnalité, le canal, le client, un extrait et un lien vers l'original.

**Sans clé LLM :** un tri par mots-clés en français prend le relais, pour la démo uniquement.

### 1.2 bis Regroupement en sujets (vue Sujets)

**Quoi :** les bugs, les questions d'usage, les avis et les demandes sont regroupés en **sujets** : ce dont parlent les clients. Un seul appel et un seul schéma pour les quatre natures ; les demandes deviennent en plus des évolutions (1.3).

**Quand :** les bugs **5 minutes** après leur tri (pour réunir les signalements d'une même panne avant l'alerte) ; les questions d'usage, les avis et les demandes avec les deux crons quotidiens, ou le bouton « Regrouper ».

**Comment :** un appel au LLM par nature et par lot de 20 (`app/topics/_lib/grouping-llm.ts`), avec les 60 sujets les plus récents de cette nature. Chaque feedback rejoint un sujet existant ou en crée un. Seule la définition de « même chose » change : le même dysfonctionnement pour un bug, la même question, le même thème pour un avis (avec le ton de chaque avis).

**Ce que le code vérifie et calcule** (`grouping-plan.ts`) : les ids hors lot, hors catalogue ou hors sujets existants sont ignorés ; un feedback oublié par le modèle devient un sujet à lui seul. Les compteurs, les clients, la tendance, « critique », les risques de churn, les tons et la note moyenne sont calculés, jamais demandés au modèle.

### 1.3 Demandes en Évolutions : regrouper, puis estimer

**Deux temps séparés.** Le **regroupement** se fait tout seul : cron à 6 h et 13 h UTC (`vercel.json`), ou « Regrouper » dans la vue Sujets. L'**estimation** (le RICE) se fait quand le PO arbitre : « Estimer » dans le bandeau d'Évolutions (toutes les évolutions à étudier non estimées ou à ré-estimer) ou dans la fiche d'une évolution. Le cron ne coûte donc plus d'appel RICE.

**Le RICE est une photo datée :** « estimé le … sur N demandes ». Les demandes rattachées ensuite apparaissent « +N depuis l'estimation », en tête de la fiche et surlignées. Le badge **« À ré-estimer »** s'affiche dès 3 nouvelles demandes, ou +50 % depuis l'estimation, ou un nouveau client à risque de churn (`app/evolutions/_lib/estimation.ts`). Une évolution regroupée mais pas encore estimée est **« Non estimée »** : sans score, hors de la matrice. À l'acceptation d'une évolution non estimée ou à ré-estimer, l'app propose de l'estimer d'abord, sans bloquer.

**Comment :** seules les demandes **pas encore regroupées** sont envoyées au LLM, par lots de 20. Les deux appels ci-dessous (`app/evolutions/_lib/analysis-llm.ts`) sont enregistrés dans `llm_calls` et visibles dans l'onglet Coûts : le premier au regroupement, le second à l'estimation (`regroup.ts`, par 8 évolutions, sur toutes leurs demandes).

1. **Regroupement** (usage `grouping`) : l'appel commun à toutes les natures (`app/topics/_lib/grouping-llm.ts`, nature « demande »), avec le catalogue (et la description des fonctionnalités) et la liste des Évolutions existantes. Pour chaque besoin, le modèle :
   - **rattache** les demandes à une Évolution existante qui exprime le même besoin, ou en **crée** une ;
   - cite l'**extrait** de chaque message qui justifie le rattachement (un message peut nourrir plusieurs Évolutions) ;
   - classe l'Évolution : `new_feature`, `improvement` (améliore une fonctionnalité du catalogue) ou `already_exists` (le catalogue la couvre déjà : un problème de visibilité, pas de développement) ;
   - écrit un **résumé synthétique** du besoin, sa **confiance dans le regroupement** (sûr, probable, à vérifier) et les **différences** entre les demandes regroupées.
2. **RICE** (usage `rice`), à l'estimation : les extraits et le début de chaque demande de l'évolution. Le modèle juge **chaque nouvelle demande séparément** : clarté, gravité (bloquant, contournement coûteux, contournement léger, confort, non précisé), coût du contournement (aucun, quelques minutes, des heures par semaine, autre outil ou erreurs), fréquence (quotidienne, hebdo, mensuelle, occasionnelle, non précisée), portée (une personne, un rôle, une équipe, toute l'organisation, non précisée) et enjeu commercial (aucun, attente longue, risque de départ, contrat bloqué). Le code combine les demandes de l'évolution, anciennes et nouvelles : la gravité la plus sérieuse, le coût le plus élevé, la fréquence médiane, la portée la plus large, l'enjeu le plus fort (`combineRequestSignals`, gardés sur `topic_feedbacks.signals`). L'impact est calculé à partir de cette synthèse (en cas d'égalité sur la fréquence, la plus haute est prise) : voir 1.4 quater. Impact et confiance sont recalculés à l'affichage avec les règles en vigueur. Le modèle répond aussi sur l'accord entre les demandes, avec une justification. Un besoin oublié par cet appel reçoit des signaux non précisés, signalés « à vérifier » (sa confiance tombe donc à 50 %).
3. **Effort** (usage `effort`), à l'estimation, en même temps que l'appel RICE et sur son propre modèle (`EFFORT_PROVIDER`, `<FOURNISSEUR>_EFFORT_MODEL`) : le titre, le problème, le résumé, le type, la fonctionnalité existante (avec sa description) et cinq extraits au plus. Le modèle décrit d'abord ce qu'il faut construire, puis donne la taille (XS à XL). Pour l'instant une estimation normale, sans le code. Un besoin oublié reçoit M. Le raisonnement suit la justification RICE de l'évolution.

Chaque étape a son fournisseur et son modèle (`lib/llm.ts`) : tri, regroupement, RICE, effort, alignement, user stories. Par exemple `GROUPING_PROVIDER=openai` et `OPENAI_GROUPING_MODEL`, ou `RICE_PROVIDER=groq` et `GROQ_RICE_MODEL` ; à défaut `LLM_PROVIDER` et `<FOURNISSEUR>_MODEL` (voir `.env.example`). Si l'un des deux échoue, le lot n'est pas écrit et ses demandes restent à analyser.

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

### 1.4 Règles ajoutées par l'équipe (onglet Paramétrage)

L'onglet **Agent** permet au PO et au service client d'affiner l'agent sans toucher au code :

- **Tri, règles appliquées par le code** : seuil de criticité, modules dont tout bug est critique, mots-clés qui rendent un bug bloquant (accents et majuscules ignorés). Ce sont elles qui décident ce qui part dans `#dev`.
- **Tri et Analyse, consignes en texte libre** : ajoutées à la fin du prompt système, 20 au maximum par onglet et 3 000 caractères au total, car elles sont envoyées à chaque appel.
- **Traçabilité** : chaque feedback trié et chaque analyse gardent la version des règles utilisée, et le contenu de chaque version est conservé.
- **Mesure** : le bouton « Tester sur les 68 feedbacks de démo » rejoue le tri avec les règles en vigueur et compare au test précédent.
- Les règles s'appliquent aux nouveaux feedbacks et aux nouvelles analyses, pas à l'historique.

### 1.4 bis Priorisation : formule, criticité, premium, stratégie et churn

Le LLM propose impact, confiance et effort ; **le score est calculé par le code**, à chaque affichage, avec la formule enregistrée dans Paramétrage → RICE :

`score = Reach^a × Impact^b × Confiance^c × Criticité^d × Alignement^e × Churn^g ÷ Effort^f`

- Les poids sont des **exposants** (Off, 0,5, 1, 1,5, 2). Multiplier par une constante ne changerait pas le classement. Par défaut : RICE classique (criticité, alignement et churn sur Off).
- **Criticité** : celle de la fonctionnalité concernée dans Configuration → Produit, sinon celle du module, divisée par 5 (une criticité de 5 est neutre). Inconnue = neutre. Le LLM a pour consigne de ne pas l'intégrer à l'impact, pour ne pas la compter deux fois.
- **Clients premium** : une demande envoyée depuis un domaine premium (Configuration → Stratégie) compte N fois dans le Reach. Reconnu sur les emails et Gorgias, pas sur Trustpilot. Un Reach saisi à la main par le PO n'est pas repondéré.
- **Alignement stratégique** : un appel LLM séparé, léger (titre et résumé des évolutions, 40 par appel), classe chaque évolution à étudier ou acceptée en alignée / neutre / hors stratégie, avec une phrase qui cite la stratégie. Il tourne à la fin de chaque « Estimer », pour les évolutions jamais évaluées. La stratégie est un réglage ponctuel : la changer ne rejuge pas les évolutions déjà évaluées (chacune garde la version du texte sur laquelle elle l'a été). Modèle : étape `alignment` (`ALIGNMENT_PROVIDER`, `<FOURNISSEUR>_ALIGNMENT_MODEL`). Le code applique le coefficient choisi (par défaut ×1,5 / ×1 / ×0,7). Sans LLM : rapprochement par mots communs, les phrases « pas une priorité », « plus tard »… donnent « hors stratégie ».
- **Risque de churn** : repéré par le tri sur chaque feedback (`churn_risk`). Trois niveaux, chacun avec son coefficient réglable : aucune demande à risque (×1 par défaut), au moins une demande d'un client à risque (×1,5), au moins une venant d'un domaine premium (×2). Comme l'alignement, le coefficient est ensuite élevé à son poids. Attention au double compte : l'appel RICE remonte déjà l'impact d'un cran quand un client menace de partir (enjeu commercial `churn_risk`).

### 1.4 ter Rédaction des user stories (onglet User stories)

Deux appels par évolution acceptée, lancés à l'acceptation (après la réponse) ou au bouton : la rédaction, puis une relecture (désactivable). Modèle : l'étape `story` (`STORY_PROVIDER`, `<FOURNISSEUR>_STORY_MODEL` ; sur Groq `openai/gpt-oss-120b` par défaut), raisonnement « medium », avec le modèle par défaut en secours.

L'agent reçoit l'évolution, 15 messages clients au plus (avec le domaine de l'entreprise, jamais l'adresse email), la stratégie et les personas. Il déduit qui a vraiment le besoin, choisit le persona (ou en nomme un nouveau), et rédige « En tant que… je veux pouvoir… afin de… », « À cet effet : … » et les rubriques choisies par l'équipe dans Paramétrage → User stories : contexte, périmètre et hors périmètre, critères d'acceptation (un comportement testable chacun, sans doublon), exigences non fonctionnelles, mesure du succès, questions ouvertes. Il imite les **stories exemplaires** de l'équipe (deux par défaut, modifiables, trois au plus), pour le format et le niveau de détail. La **relecture** vérifie ensuite une checklist (persona précis, critères sans doublon, droits et cas d'erreur couverts, hors périmètre, aucun chiffre inventé) et renvoie la version corrigée ; si elle échoue, le brouillon est gardé. Le besoin reste formulé sans solution. Si les messages ne donnent qu'une solution, la story est marquée « À creuser » avec les questions à poser aux clients.

**Une évolution = un besoin = une story** : l'agent choisit le persona principal ; un besoin nettement différent repéré dans les demandes est listé à part (« à traiter à part ») au lieu de produire une autre story. Le code rattache le persona par id ou par nom proche, ajoute la complexité (reprise de l'effort de l'évolution) et met le tout en un texte que le PO modifie librement. Réécrire remplace les stories, après confirmation si elles ont été modifiées.

### 1.4 quater Impact et confiance calculés, mesurés face à un jeu de référence

Le LLM ne choisit plus l'impact ni la confiance. Il répond à des questions factuelles sur les messages, et le code en déduit les valeurs (`app/evolutions/_lib/rice-signals.ts`) :

- **Impact = la douleur côté utilisateur** : bloquant → Fort, contournement → Moyen, confort → Faible ; usage quotidien +1 cran, hebdomadaire ou mensuel 0, occasionnel −1 ; une seule personne concernée chez le client −1 ; un contournement qui coûte des heures par semaine (ou un autre outil, des erreurs) +1 ; un risque de départ ou un contrat bloqué +1. Si les messages ne disent rien du blocage, de la fréquence ou de la portée, le LLM répond « non précisé » (`unknown`) au lieu de deviner : le code prend alors une valeur neutre (blocage non précisé → Moyen, pas de cran en plus ou en moins). La valeur pour l'entreprise (criticité, alignement) reste un facteur séparé de la formule, pour ne pas la compter deux fois.
- **Confiance** : clarté du besoin (explicite 2, en partie 1, solution seulement 0 ; jugée demande par demande et gardée sur le lien `topic_feedbacks.clarity`, l'évolution prend la **meilleure** de toutes ses demandes, anciennes et nouvelles : il suffit qu'un client explique son problème pour qu'on le comprenne) + concordance des demandes (2/1/0) + entreprises distinctes (1 → 0, 2 → 1, 3+ → 2). 5–6 points → 100 %, 3–4 → 80 %, sinon 50 %. Puis **un cran de moins par signal d'impact non précisé** (l'impact a été estimé sur des valeurs neutres), jamais sous 50 %. Le détail de l'évolution affiche le nombre de signaux non précisés. Sans LLM, les besoins hors du jeu de démo ont leurs trois signaux non précisés.
- **Effort** : toujours estimé par le LLM (taille XS à XL), faute d'accès au code.

Le jeu de référence est enregistré en base (`golden_evolutions`, `golden_feedbacks`) et se modifie dans Qualité → Regroupement (besoins, feedbacks annotés) et RICE (valeurs attendues) → Jeu de références : ajout, modification, suppression des évolutions de référence (signaux et effort attendus) et des feedbacks annotés (bug et demandes attendus). Tables vides = chargement des données de démo (13 évolutions, 68 feedbacks). Trois évaluations séparées, chacune sur son modèle, mesurent une fonction à la fois (voir 1.7). l'onglet Qualité (mode Dev) affiche ces écarts besoin par besoin, et, en production, la part des valeurs corrigées par le PO.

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
- **L'alignement** suit la même règle, mais l'agent ne le juge qu'une fois, à la première estimation : `strategic_fit` reste son avis, la correction du PO est dans `po_overrides.alignment`. Le journal garde aussi le texte de la stratégie de ce moment-là (`rice_corrections.strategy`).
- **Journal `rice_corrections`**, jamais modifié : chaque décision du PO (correction, retour à l'agent, garder, prendre celle de l'agent, et les corrections effacées parce que l'IA est d'accord), avec la valeur de l'IA, l'ancienne et la nouvelle, et une copie de ce que l'IA avait en main (signaux, effort, justification, demandes rattachées, analyse, modèle, version des règles). Avec les évolutions acceptées sans correction (exemples positifs), c'est la matière d'un futur fine-tuning.

### 1.5 Ce qui est volontairement ignoré

| Signal | Pourquoi |
| --- | --- |
| Ponctuation (« !!! »), majuscules, ton en colère | Le ton ne mesure pas la gravité : un client poli bloqué sur sa facturation est plus urgent qu'un client furieux pour une couleur. C'est aussi facile à contourner, et ça varie selon les personnes et les cultures. |
| Analyse de sentiment | Pas de score : l'avis général est une nature (`isOpinion`), le départ possible un drapeau (`churnRisk`). Voir 2.2. |
| Note Trustpilot dans le score | Affichée, mais n'entre pas dans le RICE. |

### 1.6 Limites connues

- **Un seul bug par message** : si un message décrit deux bugs distincts, seul le principal est enregistré.
- **Regroupement des sujets par LLM, sans correction possible pour l'instant** : un sujet mal regroupé (bug, question, avis) ne se scinde ni ne se fusionne encore depuis la vue Sujets.
- **L'effort est estimé sans accès au code** : c'est une proposition, que le PO ou l'équipe technique corrige.
- **Le regroupement par LLM n'est pas parfait** : le PO le corrige en scindant ou en fusionnant des Évolutions (voir 2.5).
- **Pas d'authentification** : les Server Actions et les webhooks sont publics (les webhooks sont protégés par `FEEDBACK_WEBHOOK_SECRET`).

### 1.7 Comment on le mesure

- **Évaluations séparées** (`scripts/evals/`, affichées dans le terminal, pas encore enregistrées), 3 essais par défaut, `-- --runs 5` pour plus :
  - `npm run eval:grouping` : le **regroupement seul** (un seul appel, son modèle) sur les demandes d'évolution du jeu de référence, le tri supposé parfait. Taux d'erreur, rattachements justes, demandes retrouvées, besoins coupés, évolutions mélangées, bon type, bonne fonctionnalité, stabilité, et le détail par besoin. `-- --rules` : regroupement par mots-clés, sans LLM.
  - `npm run eval:rice` : l'**appel RICE seul**, sur les **groupes de référence** (chaque besoin avec exactement ses demandes annotées, pour qu'une erreur de regroupement ne fausse pas la mesure). Impact et confiance calculés par le code comme dans « Estimer », comparés aux valeurs attendues : juste, à un cran, écart moyen, stabilité ; l'avis global du LLM sur l'impact en contrôle ; la part des signaux justes ; les besoins oubliés.
  - `npm run eval:effort` : l'**appel effort seul**, sur les mêmes groupes de référence, comparé à la taille attendue : juste, à une taille près, écart moyen, tendance (surestime ou sous-estime), stabilité, et le raisonnement du modèle quand il se trompe.
  - Leurs coûts apparaissent dans Coûts (`eval_grouping`, `eval_rice`, `eval_effort`).
- `npm run eval:triage` (ou le bouton « Tester » de Paramétrage → Tri) fait tourner le tri sur les **feedbacks annotés** du jeu de références (71 dans les données de démo). Il affiche la précision (bug, demande, critique, module, question d'usage, avis), les risques de churn trouvés et ceux signalés à tort, les erreurs et les tokens consommés.
- `npm run eval` (ou Qualité → Regroupement / RICE / Effort → Évaluations) fait tourner **le regroupement, le RICE et l'effort** sur le jeu de référence, 3 fois par défaut, et range le résultat sous un **numéro de version**. La version est l'empreinte des modèles, des prompts, des schémas zod, des règles de calcul (`RULES_VERSION`), du catalogue et du jeu de référence. Cinq taux d'erreur : Regroupement, Reach, Impact, Confiance, Effort. Pour Impact, Confiance et Effort, une valeur à un cran de la référence compte pour moitié, et seuls les besoins trouvés comptent (un besoin mal regroupé pèse déjà sur Regroupement et Reach). Le graphique montre la moyenne et l'écart min–max entre les essais.
- Un changement des **seules règles de calcul** se mesure sans LLM : « Rejouer » recalcule les réponses gardées d'une évaluation avec le calcul actuel. L'impact et la confiance attendus sont des valeurs figées du jeu de référence, pas un calcul : sinon un changement de règle déplacerait aussi la référence.
- Les tests (`npm test`, rangés dans `tests/unit`, `tests/scenarios`, `tests/evals`, voir `tests/README.md`) couvrent la règle « critique », les vérifications de l'analyse, le calcul RICE et des fréquences, et le regroupement des données de démo.

---

## 2. Ce qu'il faut ajouter

Classé par priorité. Le coût indiqué est le coût LLM supplémentaire.

### 2.1 Risque de départ client (churn) · détection faite

- Fait : deux champs de plus dans le même appel de tri, `churnRisk` et `churnSignal` (l'extrait), affichés en badge dans Feedbacks.
- Reste : le remonter sur le sujet et l'Évolution, et alerter #product quand un client à risque écrit.

### 2.2 Sentiment · priorité moyenne · coût quasi nul

- Trois valeurs (`negative`, `neutral`, `positive`) plutôt qu'un score à virgule, peu fiable avec un petit modèle.
- **Affichage et tendances seulement** (« les avis sur le Gantt se dégradent-ils ? ») : il n'entre ni dans la règle « critique » ni dans le RICE.

### 2.3 Nombre d'utilisateurs touchés · priorité haute · coût quasi nul

- Extraire le nombre quand le message le donne (« 45 personnes bloquées »).
- Utilisable dans la règle « critique » (par exemple : critique si au moins 10 personnes sont bloquées) et comme Reach proposé.

### 2.4 Regrouper les bugs · fait

- Fait : les bugs sont des sujets (`topics`, nature `bug`) ; une même panne signalée dix fois fait un sujet avec dix signalements, et une seule alerte. Un message peut aller dans plusieurs sujets.
- Reste : le statut traité / non traité, à porter sur le sujet plutôt que sur chaque message.

### 2.5 Corriger le regroupement des Évolutions · fait

- Matrice → **Scinder** : le PO choisit une bulle, glisse des demandes vers une nouvelle évolution (titre, description). RICE, signaux, corrections, module et alignement sont copiés ; impact et confiance suivent ensuite les signaux propres des demandes déplacées.
- Matrice → **Fusionner** : le PO choisit deux bulles ; la première est gardée (« Inverser » pour changer), elle reçoit les demandes et le journal des corrections RICE de la seconde, qui disparaît. Toutes les valeurs se modifient dans la fenêtre et l'emportent sur le recalcul.
- Seulement sur les évolutions **à étudier** (une évolution acceptée a déjà ses user stories).
- **Recalculer le RICE** : l'appel RICE seul, une fois pour les évolutions concernées (`app/evolutions/_lib/regroup.ts`), compté dans Coûts et journalisé comme une analyse `po_regroup`, qui n'apparaît pas comme « dernière analyse ».
- **Journal `grouping_corrections`** : chaque scission ou fusion, avec ce que l'agent avait regroupé (demandes, titre, modèle) et ce que le PO en a fait. Ce sont les erreurs de regroupement, pour un futur fine-tuning.

### 2.6 Valeur du client · priorité moyenne

- Relier les feedbacks aux comptes clients (plan, nombre de sièges, chiffre d'affaires) pour pondérer le Reach et la criticité : une demande de 3 clients Entreprise ne pèse pas comme 3 comptes gratuits.

### 2.7 Effort à partir du code · priorité basse

1. **Aujourd'hui** : un appel à part (étape `effort`, son propre modèle), sans le code ; proposé par l'agent et corrigé par l'équipe. Évalué dans Qualité → Effort.
2. **Carte du code** : analyser le repo une seule fois pour résumer chaque module (dossiers, taille, dépendances), puis estimer à partir de ce résumé. Quelques milliers de tokens par estimation.
3. **Recherche ciblée à la demande** : un bouton « Estimer avec le code » qui lit les quelques fichiers concernés via l'API GitHub. Quelques dizaines de milliers de tokens par estimation, donc au clic seulement.

### 2.8 Mesurer l'analyse comme le tri · fait

- **Fait** : `npm run eval` et Qualité → Regroupement / RICE / Effort → Évaluations (voir 1.7).

### 2.9 Production · avant tout déploiement réel

- **Authentification** (Supabase Auth) et vérification de l'utilisateur dans chaque Server Action, puis passage au client Supabase de l'utilisateur pour que les règles RLS s'appliquent.
- **RGPD** : les feedbacks contiennent des noms et des emails de clients. Prévoir une durée de conservation, par exemple une anonymisation après 12 mois.
- **Limiter les appels** aux webhooks et au LLM, pour protéger le quota.
