# thiga_agent_test

An app destined to help product owner parse customer feedbacks and assign them priorities. 

## Agents

We've split the agents into different usages, so as to be able to switch model and providers (to reduce costs and adjust aquality): 

Our agents are dedicated to : 

### triage : assigning a nature to a customer feedback (bug, request, opinion, usage help). A small model, operating as soon as the feedbacks arrives in our custom inbox.

### grouping : creates topics federating multiple customers feedbacks whose main message actually have the same object. The LLM is granted access to the product features so they can estimate which part of the product the bug or request is about. Topics are incremented and updated with incoming messages. 

Grouping of bugs happens on the fly, as soon as a message is triaged as bug. However, for feedbacks of other natures (feature requests, opinions), a cron handles the grouping twice a day, considering there's no urgency. If the Product owner visits the website in the meantime, he can initiate a pending grouping via a CTA button.

### rice : for topics grouping feedbacks of nature "feature_request", the LLM calculates rice signals.

The LLM onoy calculates the RICE signals for each feedbacks. It's the code that compute the Reach, Impact, and Confidence, as well as the strategic alignement.
The code applies any personalized critera formula chosen by the tennant in "Paramètres".

### Effort : this parameter of the RICE is computed separately for now, in the hope that we will be able to read from github speeific elements of the sAAS repository (the package.json or design system for examples) to fine-tune the effort required for development.

### Redacting user stories.

## Issues tab: listening to customer feedback

Feedback from three channels lands in one `feedbacks` table (migration `20261126200000_create_feedbacks.sql`). Run it like the first migration (SQL Editor, or `npx supabase db push`). Without Supabase, feedbacks are kept in memory (demo mode).

While the Issues tab is open, it checks for new emails and refreshes the list every minute, so webhooks show up too.

### Emails (Gmail, IMAP)

Only emails sent to `FEEDBACK_EMAIL_ADDRESS` (default `emilie.martindonati+thiga@gmail.com`) are imported. They are searched in "All Mail", so filtered or archived emails are found too.

1. On the Google account: turn on 2-Step Verification, then create an app password at https://myaccount.google.com/apppasswords.
2. In `.env.local`, set `GMAIL_IMAP_USER` (the Gmail address) and `GMAIL_IMAP_APP_PASSWORD` (the 16 characters; spaces are ignored).
3. Restart `npm run dev`, then send an email to the +thiga address.

The first sync looks back 30 days. After that, only new emails are fetched (state kept in `email_sync_state`). The quoted thread of replies is removed.

### Trustpilot and Gorgias (webhooks)

| Channel | Endpoint | Format |
| --- | --- | --- |
| Trustpilot | `POST /api/webhooks/trustpilot` | Trustpilot's webhook format: `{ "events": [{ "eventName": "service-review-created", "eventData": { ... } }] }` |
| Gorgias | `POST /api/webhooks/gorgias` | Body template of a Gorgias HTTP integration (see below) |

Set `FEEDBACK_WEBHOOK_SECRET` and send it in the `x-webhook-secret` header or the `?secret=` query parameter. It is required in production. Duplicates (same source and id) are ignored.

Gorgias body template (Settings → HTTP integration, trigger "Ticket created"). Map `message` to the variable holding the customer's first message (see the Gorgias variables documentation):

```json
{
  "event": "ticket-created",
  "ticket": {
    "id": "{{ticket.id}}",
    "subject": "{{ticket.subject}}",
    "channel": "{{ticket.channel}}",
    "created_datetime": "{{ticket.created_datetime}}",
    "customer": { "name": "{{ticket.customer.name}}", "email": "{{ticket.customer.email}}" },
    "message": "…"
  }
}
```

### Simulating reviews and tickets

- In the app: "Simuler un avis Trustpilot" and "Simuler un ticket Gorgias" buttons. They build a payload in the real webhook format and ingest it through the same code as the webhook routes.
- Over HTTP, like the real services: `npm run simulate -- trustpilot 3` or `npm run simulate -- gorgias` (`APP_URL` for a deployed app).

The fake data (`app/issues/_lib/simulated-data.ts`) has recurring themes on purpose (report export, failed payments, slow CSV import, mobile app, Slack…), so the analysis has patterns to find.

## Triage and critical-bug alerts

Every new feedback is triaged once, by batches of up to 20 per LLM call (migrations `…210000_feedbacks_triage_fields.sql` and `…220000_feedbacks_bug_alerts.sql`):

- its natures, which add up: bug, feature request, usage question, opinion (or none), plus a churn risk with the words that show it;
- for a bug: a one-sentence summary, the module and feature from the Configuration, and whether it blocks users.

Triage runs right after a webhook or a simulation (the webhook answers first, see `after()`), and every minute from the Issues page to catch up. Without an LLM key, rule-based triage takes over (less reliable).

**Critical is decided in code**, not by the model (`app/issues/_lib/triage-rules.ts`): a bug is critical when it is blocking, or when the criticity of its feature (or of its module) is at least `BUG_CRITICAL_THRESHOLD` (default 8).

Critical bugs are posted to the `#dev` Slack channel through an Incoming Webhook (works on the free plan):

1. https://api.slack.com/apps → **Create New App** → **From scratch** → pick your workspace.
2. **Incoming Webhooks** → turn on → **Add New Webhook** → choose `#dev` → copy the URL.
3. Put it in `.env.local` as `SLACK_DEV_WEBHOOK_URL`, restart, then click "Envoyer une alerte de test" in the Issues tab.

**One alert per bug, not per message.** A bug waits 5 minutes after its triage for other reports of the same problem; then the bugs are grouped into topics (Sujets tab) and each critical topic is alerted once, with its number of reports and customers. Later reports of a topic alerted less than 24 hours ago join that alert (`alert_grouped_with`) without a new message. If Slack is down, the alert is retried on the next run.

The 5-minute pass needs something that runs every minute. On Vercel's free plan crons run once a day, so Supabase does it (migration `…070000_bugs_cron.sql`, `pg_cron` + `pg_net`): every minute it calls `/api/cron/bugs`, which triages what is new, groups the bugs and sends the alerts. Once the app is deployed, add two secrets in the Supabase SQL editor (the job does nothing without them):

```sql
select vault.create_secret('https://<your-app>.vercel.app', 'app_url');
select vault.create_secret('<the CRON_SECRET of the Vercel project>', 'cron_secret');
```

Locally, the Issues page does the same every minute while it is open, and "Regrouper" in the Sujets tab groups everything at once.

### Evening digest in #product

Every evening (`vercel.json`, `/api/cron/product-digest`, 17:00 UTC), if more than `PRODUCT_DIGEST_THRESHOLD` elements (default 10) wait for the product owner (evolutions to study, RICE corrections "à revoir", user stories to validate), a digest goes to #product. Requests the agent has not analyzed yet are mentioned but not counted.

A Slack Incoming Webhook posts to one channel only: create a second one for #product (same app → Incoming Webhooks → Add New Webhook → `#product`) and put it in `.env.local` as `SLACK_PRODUCT_WEBHOOK_URL`. To try it locally, even below the threshold: `curl "http://localhost:3000/api/cron/product-digest?force=1"`.

### Measuring the triage, and each analysis call alone

```bash
npm run eval:triage            # with the LLM in .env.local
npm run eval:triage -- --rules # rule-based triage
npm run eval:grouping          # the grouping alone, on the golden requests (-- --rules: keywords)
npm run eval:rice              # the RICE call alone, on the golden groups (-- --runs 5)
npm run eval:effort            # the effort call alone, on the golden groups (-- --runs 5)
```

Runs the triage on the 32 annotated demo feedbacks (`simulated-data.ts`) and prints accuracy (bug, request, critical, module), the mistakes and the tokens used.

### Measuring the analysis, version by version

```bash
npm run eval                 # 3 runs with the LLM in .env.local
npm run eval -- --runs 5     # more runs, a tighter min–max band
npm run eval -- --rules      # rule-based analysis, no LLM
npm run eval -- --replay     # the last LLM evaluation, its stored answers recomputed with the current rules
```

Also in **Qualité → Regroupement / RICE → Évaluations** ("Évaluer la version actuelle", "Rejouer avec le calcul actuel"). Each evaluation runs the grouping and the RICE on the golden dataset and stores, in `agent_evals` (`agent` = analysis):

- **the version**: a hash of the two models, the two prompts, the two zod schemas, `RULES_VERSION` (`rice-signals.ts`), the catalog and the golden dataset. Changing any of them makes a new version (V1, V2…); the page lists what changed since the last one.
- **five error rates** (0 % = perfect): Regroupement (wrong and missed links between requests), Reach (gap with the expected number of customers), Impact, Confiance, Effort (mean error over the needs found: 0 = the expected value, ½ = one notch away, 1 = further; needs not found only count in Regroupement and Reach). The chart shows the mean of the runs with the min–max band; a click on a version shows the per-need detail.
- **the raw LLM answers**, so a change of the computation rules alone can be measured without calling the LLM again (replay). The expected impact and confidence of each golden need are stored values (`golden_evolutions.expected_impact`, `expected_confidence`), not recomputed: otherwise a rule change would move the reference too.

"Vider la base de données" (Configuration) can also delete the evaluations (`agent_evals`) and the cost traces (`llm_calls`).

## Sujets tab

What customers talk about, grouped, one tab per nature: Questions d'usage, Avis, Bugs, Demandes (`app/topics/`).

- **Grouping**: one LLM call per nature and per batch of 20 (`_lib/grouping-llm.ts`), with the most recently active topics of that nature: each feedback joins an existing topic or makes a new one. Only "what is the same thing" changes: the same malfunction for bugs, the same question, the same theme for opinions (with the tone of each feedback), the same need for requests (with the kind of evolution). The requests go through the same call and schema (nature `request`), then the Evolutions analysis writes them as evolutions.
- **When**: bugs 5 minutes after they arrive (see above); usage questions and opinions with the two daily crons, or the "Regrouper" button.
- **What the code checks** (`_lib/grouping-plan.ts`): ids outside the batch, the catalog or the existing topics are ignored, and a feedback the model left out becomes a topic of its own.
- **Computed, never asked to the model**: counts, customers, last 7 days, last report, critical (a critical report), churn risks, tones, average rating. The list is sorted by what needs attention: critical, churn risk, active this week, volume.
- Without an LLM key, keywords group them (demo only).

## Evolutions tab

Feature requests are grouped into **evolutions**: customer needs, with the sources that justify them and a RICE prioritisation (migration `…230000_create_evolutions.sql`).

- **Grouping, then estimation** (migration `…080000_separate_estimation.sql`): the requests are grouped by the two daily crons (`vercel.json`, `/api/cron/analyze`) or "Regrouper" in Sujets: only requests not grouped yet are sent to the LLM, by batches of 20, with the list of existing evolutions; each request is attached to an existing evolution or creates a new one, without RICE. The RICE is estimated when the product owner clicks "Estimer" (the banner: every evolution to study not estimated or "à ré-estimer"; or the detail of one evolution). Each run is logged in `analysis_runs` (trigger `estimate` for an estimation).
- **The RICE is a dated snapshot**: "estimé le … sur N demandes", "+N depuis l'estimation" (those requests come first in the detail, highlighted), and "À ré-estimer" from 3 new requests, +50 %, or a new customer at risk of leaving (`_lib/estimation.ts`). Not estimated yet: no score, not in the matrix. Accepting one asks first whether to estimate it.
- **What the code checks**: every id the model returns (feedbacks, evolutions, catalog), RICE values snapped to the scales, quotes that must come from the message. The product owner's corrections (reach, impact, confidence, effort, strategic alignment; the signals behind a discreet "A/B" button) stay in force through later analyses; if the AI then proposes something else, the correction is flagged "à revoir" (`app/evolutions/_lib/corrections.ts`).
- **Frequencies** (requests, last 7/30 days, trend, channels, average Trustpilot rating) are computed from the stored sources, not by the LLM. Reach defaults to the number of requests.
- **RICE** = Reach × Impact × Confidence ÷ Effort (person-weeks, shown as XS to XL). Effort is estimated without access to code: the product owner or the team corrects it.
- **Views**: a list sorted by priority, number of requests or recency, filtered by module, with RICE editable on each card; an impact × effort matrix (bubble size = reach). Clicking opens a bottom panel with the need, the sources and the prioritisation.
- **Split and merge** (matrix, top right): only on evolutions to study. Split moves some requests to a new evolution (drag and drop); merge puts the second evolution into the first. Both can recompute the RICE with the LLM (RICE call only, run `po_regroup`). Each one is logged in `grouping_corrections`.
- Without an LLM key, requests are grouped by keywords (demo only).

On Vercel, set `CRON_SECRET` in the project's environment variables. Without it, the cron route only works in development.

## Demo data for the analysis

```bash
npm run seed:feedbacks                 # 71 raw feedbacks: the app triages them (Issues tab, every minute)
npm run seed:feedbacks -- --triaged    # already triaged with the expected answers: straight to "Regrouper" (Sujets)
npm run seed:feedbacks -- --reset      # delete seeded feedbacks, all evolutions and analysis runs first
```

24 Trustpilot reviews, 24 Gorgias tickets and 20 emails from `app/issues/_lib/simulated-data.ts`, inserted through the same adapters as the real webhooks and Gmail, with dates spread over the last 50 days. Ids are stable, so reruns insert nothing twice.

Raw mode exercises the real triage, so critical bugs post alerts in `#dev` (one per module per hour).

## Paramétrage tab (app/agent): rules from the product owner and customer service

`/agent` (migration `…20261127000000_create_agent_rules.sql`) has two sub-tabs, **Tri** and **Analyse**, with two kinds of rules on purpose:

- **Rules applied by the code** (Tri): critical threshold, modules where every bug is critical, keywords that make a bug blocking. They decide what goes to `#dev`; the model can't override them.
- **Instructions in plain text** (Tri and Analyse): added at the end of the system prompt, at most 20 per tab and 3,000 characters in total (they are sent with every call). The model follows them most of the time, not always.

Every triaged feedback (`triage_rules_version`) and every analysis (`analysis_runs.rules_version`) records the version of the rules it used; `agent_rule_snapshots` keeps the content of each version. "Tester sur le jeu de référence" replays the triage on the annotated demo data with the current rules and compares with the previous test. "Voir le prompt envoyé au modèle" shows the exact system prompt.

Rules apply to new feedbacks and new analyses, not retroactively.

## Tests

```bash
npm test
```

Covers the channel adapters (Trustpilot, Gorgias, email), the triage rules (what is critical), the Slack alert message, the RICE score and frequencies, the checks on the analysis, the grouping of the demo data, the demo data consistency and the merge of the configuration agent's answer into the form.

## Where things are

- `lib/supabase/`: Supabase clients
  - `client.ts`: Client Components
  - `server.ts`: Server Components and Server Functions, as the signed-in user (RLS applies)
  - `admin.ts`: server only, secret key (used for the Configuration data until sign-in exists)
  - `proxy.ts` + `/proxy.ts`: refresh the auth session on each request
  - `database.types.ts`: database types. After a schema change, regenerate them:
    `npx supabase gen types typescript --linked > lib/supabase/database.types.ts`
- `supabase/`: SQL migrations and seed
- `app/agent/`: the Paramétrage tab (rules); `_lib/rules.ts` the prompt block and versions
- `app/quality/`: the Qualité tab, one section per agent (`triage/`, `analysis/`, `stories/`), each with its reference set, evaluations and/or corrections; the code in `_lib/golden/` (reference messages, shared), `_lib/triage/`, `_lib/analysis/` (versioned evaluations, corrections journal)
- `app/topics/`: the Sujets page
  - `_lib/grouping.ts`: the grouping runs (bugs after 5 minutes, the rest on demand); `_lib/grouping-llm.ts` the prompt; `_lib/grouping-plan.ts` the checks
  - `app/api/cron/bugs`: called every minute by Supabase (`pg_cron`)
- `app/evolutions/`: the Evolutions page
  - `_lib/analysis.ts`: the analysis run; `_lib/analysis-llm.ts` the prompt; `_lib/analysis-plan.ts` the checks
  - `_lib/rice.ts`: RICE scales, score, matrix quadrants, frequencies
- `app/issues/`: the Issues page
  - `_lib/adapters.ts`: one adapter per channel → common `NewFeedback`
  - `_lib/gmail.ts`: IMAP sync
  - `_lib/store.ts`: storage (Supabase or in-memory)
  - `app/api/webhooks/*`: Trustpilot and Gorgias webhooks
- `app/configuration/`: the Configuration page
  - `_lib/repository.ts`: reads and saves modules
  - `actions.ts`: the save Server Function

## Data model

All tables live in `public`, with row-level security on (read-only for signed-in users). The app writes with the server-side secret key. Without Supabase, the same data is kept in memory (demo mode). Schema: `supabase/migrations/`; TypeScript types (written by hand, keep them in sync): `lib/supabase/database.types.ts`.

```
modules 1─n features            (feedbacks and topics point to a module / feature)

feedbacks n─n topics            (through topic_feedbacks, with the quoted excerpt)
topics 1─1 evolutions           (same id: a topic of nature "request" seen for arbitration)
feedbacks ──> feedbacks         (alert_grouped_with: duplicate of an earlier bug report)
topics, evolutions ──> analysis_runs (last_run_id)
evolutions 1─n user_stories n─1 personas
```

### Configuration (set by the product owner)

| Table | What it holds |
| --- | --- |
| `modules` | Name, description, criticity (1–10), last update date, position. |
| `features` | Same fields, plus `module_id` (deleted with its module). Read nested: `select('*, features(*)')`; saved in one transaction by the `save_configuration(payload)` function. |
| `personas` | Name, description, position: the "As a…" of user stories. |
| `product_strategy` | A single row (`id = true`): the six-month strategy (free text), its start month (`period_start`), and the email domains of premium customers (`premium_domains`). |

### Feedbacks (Issues tab)

| Table | What it holds |
| --- | --- |
| `feedbacks` | One customer message: `source` (email, trustpilot, gorgias), `external_id` (unique per source), author name and email, subject, body, rating, `received_at`, `source_url`, `raw` payload. |
| | Triage, set by the code from the LLM's answer: `triaged_at`, the natures, which add up (`is_bug`, `is_feature_request`, `is_usage_question`, `is_opinion`), `churn_risk` and `churn_signal` (the words that show it), `module_id`, `feature_id`, `is_blocking`, `is_critical`, `bug_summary`, `bug_status`, `triage_rules_version`. |
| | Alerts: `alerted_at`, `alert_grouped_with` (the earlier report of the same bug). Analysis: `analyzed`. |
| | Grouping: `bug_grouped_at`, `usage_grouped_at`, `opinion_grouped_at` (set when claimed by a grouping run, cleared if it fails; requests use `analyzed`). |
| `email_sync_state` | Where the Gmail sync stopped, per mailbox. |

### Topics and evolutions (grouped feedbacks)

A topic is what customers talk about, whatever its nature; an evolution is the arbitration side of a topic of nature "request", with the same id (deleted with its topic). Bugs, usage questions and opinions are grouped by `app/topics/`, requests by the evolutions analysis.

| Table | What it holds |
| --- | --- |
| `topics` | `nature` (bug, request, usage, opinion), title, problem, summary, `module_id`, `feature_id`, `last_run_id`, `alerted_at` (bugs: the last #dev alert). |
| | Grouping: `grouping_confidence` (high, medium, low: how sure the grouping call is that the feedbacks express the same need), `grouping_differences` (what differs between them). |
| `topic_feedbacks` | Link topic ↔ feedback, with the quoted excerpt, the `clarity` of that request (explicit, partial, solution_only; the evolution takes the best one), its `signals` (severity, workaround cost, frequency, audience, business stakes, combined by the code into the evolution's signals) and the analysis run that made it. For opinions, the `tone` of the feedback on the theme (positive, negative, mixed). |
| `evolutions` | `id` = its topic's id, `kind` (new_feature, improvement, already_exists), `status` (to_review, accepted, rejected, shipped), `estimated_at` and `estimated_requests` (when the RICE was estimated and on how many requests; null = not estimated). Writing of its user story: `stories_status` (pending, running, ready, failed), `stories_error`, `stories_updated_at`. |
| | RICE in force: `rice_reach` (null = number of requests), `rice_impact`, `rice_confidence`, `rice_effort`, `rice_rationale`, `rice_signals` (the signals in force; impact and confidence are computed from them), `po_edited_fields` (now only `reach`, set by hand). |
| | AI vs PO: `ai_rice_signals` and `ai_effort_size` (the AI's last proposal, updated by every analysis), `po_overrides` (the PO's corrections of signals and effort, each with the AI value it replaced), `po_to_review` (corrections the AI no longer agrees with). |
| | Strategy: `strategic_fit` (aligned, neutral, off), `strategic_fit_reason`, `strategy_version` (the strategy text it was judged on). |
| `analysis_runs` | One analysis (button or cron): trigger, status, model, counts, tokens, `rules_version`, error. |

The priority score is not stored: it is computed on display from the RICE values, the criticity, the premium requests and the formula in `agent_settings.formula`.

### User stories

| Table | What it holds |
| --- | --- |
| `user_stories` | One story per accepted evolution: `persona_id` / `persona_name`, `body` (the full text, edited by the PO), `status` (draft, validated, synced), `hypothesis` ("to dig"), `po_edited`, `model`. |

### Agent rules (Paramétrage tab)

| Table | What it holds |
| --- | --- |
| `agent_settings` | One row per scope. Triage: `critical_threshold`, `always_critical_module_ids`, `blocking_keywords`. Analysis: `formula` (weights of the priority formula; null = classic RICE). User stories: `story_format` (sections to write, up to 3 exemplary stories, proofreading on or off; null = the defaults of `story-format.ts`). |
| `agent_rules` | Plain-text instructions added to the prompt: scope (triage, analysis), text, author (product_owner, customer_service), enabled, position. |
| `agent_rule_snapshots` | The content of each rules version, so any triage or analysis can be traced back to the rules it used. |

### Observability

| Table | What it holds |
| --- | --- |
| `grouping_corrections` | Append-only log of the PO's splits and merges: `action`, `before` and `after` snapshots (title, description, kind, module, feedback ids, grouping confidence, model of the analysis), `recomputed`. Grouping errors, for a later fine-tuning. |
| `rice_corrections` | Append-only log of every PO decision on the RICE (edit, revert, keep, accept_ai, auto_cleared): field, AI value, previous and new value, and a snapshot of the AI proposal and its input (signals, effort, rationale, linked feedback ids, run, model, rules version). Meant for a later fine-tuning. |
| `llm_calls` | One row per LLM call, written by `trackLlm` (`lib/llm-usage.ts`): `usage`, `model`, `started_at`, `finished_at`, `duration_ms`, input / cached input / output tokens, `success`, `error`, `metadata` (e.g. `items`). `usage` is one of triage, grouping, rice, effort, alignment, user_stories, configuration, eval_triage, eval_analysis, eval_grouping, eval_rice, eval_effort (analysis = the former single analysis call). The cost is computed in code from `lib/llm-pricing.ts`. |
| `agent_evals` | Versioned evaluations of an agent (`agent`: triage or analysis; only the analysis for now) (Qualité → Regroupement / RICE → Évaluations): `version_key` / `version_number`, `fingerprint` (what the version is made of), `mode` (llm, rules, replay), `replay_of`, `runs`, `result` (error rates and per-need detail), `answers` (raw LLM answers, for replays), tokens, duration, status. |
| `golden_evolutions` | Golden dataset, reference evolutions: `key`, label, kind, feature, expected signals (`blocking`, `frequency`, `breadth`, `clarity`, `workaround_cost`, `business_stakes`), `effort_size`, and the expected `expected_impact` / `expected_confidence` (kept as values; filled once with the rules in force when null). Edited in Qualité → Regroupement (needs) and RICE (expected values) → Jeu de références; loaded with the demo data when both golden tables are empty. |
| `golden_feedbacks` | Golden dataset, annotated feedbacks: source, author, subject, body, rating, `expected_bug` (`{ module, feature, blocking }` or null), `expected_requests` (keys of `golden_evolutions`), `expected_usage`, `expected_opinion`, `expected_churn`. |
