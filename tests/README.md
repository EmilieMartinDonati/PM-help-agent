# Tests et évaluations

Trois familles de tests automatiques (Vitest, **aucun appel à un vrai LLM**, gratuits, quelques secondes), et des évaluations à part qui appellent le vrai modèle.

| Dossier | Ce que ça teste | LLM | Commande |
|---|---|---|---|
| `tests/unit/` | **Règles métier pures** : une fonction, des entrées écrites à la main, un résultat attendu. | non | `npm run test:unit` |
| `tests/scenarios/` | **Scénarios** : plusieurs modules enchaînés, avec un **faux LLM** (réponses écrites à la main) ou le stockage en mémoire. | faux LLM | `npm run test:scenarios` |
| `tests/evals/` | **Le harnais d'évaluation** et ses données : il calcule bien les écarts au jeu de référence (rejoué en mode règles, sans LLM), et le jeu de démo est cohérent. | non | `npm run test:evals` |
| `scripts/evals/` | **Évaluations réelles** : l'analyse (`npm run eval`, enregistrée et versionnée, visible dans Qualité → Évaluations) ou le tri (`npm run eval:triage`) rejoués avec le vrai modèle sur le jeu de référence. Coûtent des tokens et prennent plusieurs minutes. Pas des tests : des mesures. | **oui** | `npm run eval`, `npm run eval:triage` |

`npm test` lance les trois familles de tests (pas les évaluations réelles).

## `tests/unit/` — règles métier

| Fichier | Ce qui est vérifié |
|---|---|
| `rice.test.ts` | Échelles RICE, score, quadrants de la matrice, statistiques des demandes (fréquence, tendance). |
| `rice-signals.test.ts` | Impact et confiance calculés à partir des signaux ; combinaison des signaux de plusieurs demandes (gravité la plus sérieuse, fréquence médiane…). |
| `analysis-plan.test.ts` | Ce que le code fait des réponses du LLM : ids vérifiés, citations, fusions, clarté demande par demande, confiance de regroupement. |
| `corrections.test.ts` | Corrections du PO face aux analyses suivantes : gardée, effacée si l'IA est d'accord, « à revoir » si elle change d'avis. |
| `priority-formula.test.ts` | Formule de priorité (poids, criticité, premium, alignement), stratégie et domaines premium. |
| `triage.test.ts` | Décision du tri : bug critique, seuil, module, alerte. |
| `agent-rules.test.ts` | Règles de l'onglet Agent : consignes envoyées, version, mots-clés bloquants. |
| `apply-agent-changes.test.ts` | Assistant de configuration : modules et fonctionnalités créés ou complétés. |
| `feedback-adapters.test.ts` | Lecture des webhooks Trustpilot, Gorgias et des emails. |
| `user-stories.test.ts` | Mise en forme des user stories, personas. |
| `llm-usage.test.ts` | Journal des appels LLM et calcul des coûts. |
| `eval-scoring.test.ts` | Le calcul des taux d'erreur Impact, Confiance, Effort : à un cran près compte pour moitié, besoins non trouvés exclus ; les évaluations déjà enregistrées sont recalculées à la lecture. |
| `feedback-tabs.test.ts` | Les onglets de l'inbox Issues : Demandes (et « En attente d'analyse »), Bugs, Bugs critiques, Autres. |
| `llm-rate-limit.test.ts` | Limites de débit : délais lus dans les réponses de Groq, attente, nouvel essai. |
| `version-changes.test.ts` | Évaluations versionnées : ce qui a changé entre deux versions, en mots ; quand un rejeu est possible. |

## `tests/scenarios/` — enchaînements

| Fichier | Scénario |
|---|---|
| `analysis-two-calls.test.ts` | Un lot de demandes passe par les deux appels (regroupement puis RICE) avec un faux modèle : fusion des réponses, deux lignes dans `llm_calls`, chacune avec son modèle. |
| `corrections-store.test.ts` | Le PO corrige un signal, une analyse arrive, l'IA change d'avis, le PO prend sa valeur : état en base et journal `rice_corrections`. |
| `regroup-recompute.test.ts` | Après une scission, le RICE recalculé (LLM simulé) : un seul appel pour les deux évolutions, nouveaux signaux par demande, effort et justification ; titre et description de l'origine modifiés ; l'analyse `po_regroup` n'apparaît pas comme dernière analyse. |
| `story-review.test.ts` | User story (LLM simulé) : rédaction au format de l'équipe avec les stories exemplaires, puis relecture ; la version relue est enregistrée. |
| `split-merge.test.ts` | Le PO scinde une évolution (demandes déplacées, valeurs copiées) puis en fusionne deux (demandes et journal réunis, la seconde disparaît) ; refusé sur une évolution acceptée ; journal `grouping_corrections`. |
| `versioned-eval.test.ts` | Évaluer, réévaluer, changer une consigne, rejouer : numéros de version et réponses gardées (stockage en mémoire, sans LLM). |

## `tests/evals/` — harnais d'évaluation

| Fichier | Ce qui est vérifié |
|---|---|
| `grouping-eval.test.ts` | L'évaluation du regroupement, rejouée avec le regroupement par mots-clés : il doit retrouver chaque besoin du jeu de démo. |
| `rice-eval.test.ts` | L'évaluation RICE : calcul des écarts en crans et de la stabilité ; nourrie avec les signaux de référence, toute la chaîne doit redonner les valeurs de référence. |
| `golden-dataset.test.ts` | Le jeu de référence : passage par la base sans perte, clés, évaluations qui suivent un jeu modifié. |
| `version-eval.test.ts` | L'évaluation versionnée : 0 % d'erreur quand on lui donne la référence, rejeu identique, erreurs comptées quand les réponses divergent, empreinte stable. |
| `demo-data.test.ts` | Les données de démo : ids uniques, modules existants, chaque besoin demandé plusieurs fois. |

## Où mettre un nouveau test

- Une fonction pure (calcul, règle, mise en forme) → `tests/unit/`.
- Un cas qui traverse plusieurs modules, avec un faux LLM ou le stockage en mémoire → `tests/scenarios/`.
- Un changement du harnais d'évaluation ou du jeu de référence → `tests/evals/`.
- Mesurer un modèle, un prompt ou un schéma → pas un test : lancer une évaluation réelle (`scripts/evals/`).
