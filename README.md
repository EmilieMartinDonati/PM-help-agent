# thiga_agent_test

Next.js app (App Router) with Supabase as the database.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without Supabase settings, the Configuration page runs in **demo mode**: it shows mock data and nothing is saved.

## Connect Supabase

### 1. Create the project

Create a project on [supabase.com](https://supabase.com/dashboard).

### 2. Create the tables

In the dashboard, open **SQL Editor** and run, in this order:

1. `supabase/migrations/20261126180000_create_modules_and_features.sql`: the `modules` and `features` tables, RLS and the `save_configuration` function.
2. `supabase/seed.sql`: demo data (a HubSpot-like SaaS). Optional.

With the Supabase CLI instead (migrations only):

```bash
npx supabase login
npx supabase init          # once: creates supabase/config.toml
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

### 3. Add the keys

```bash
cp .env.example .env.local
```

Fill in `.env.local` from the dashboard (**Project Settings → API Keys**, and the project URL):

| Variable | Where it is used |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser and server |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser and server, limited by RLS |
| `SUPABASE_SECRET_KEY` | Server only, bypasses RLS. Never expose it to the browser |

Restart `npm run dev`. The Configuration page now reads from and saves to Supabase.

On Vercel, add the same three variables in **Project Settings → Environment Variables**.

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

- bug and/or feature request (a message can be both), or neither;
- for a bug: a one-sentence summary, the module and feature from the Configuration, and whether it blocks users.

Triage runs right after a webhook or a simulation (the webhook answers first, see `after()`), and every minute from the Issues page to catch up. Without an LLM key, rule-based triage takes over (less reliable).

**Critical is decided in code**, not by the model (`app/issues/_lib/triage-rules.ts`): a bug is critical when it is blocking, or when the criticity of its feature (or of its module) is at least `BUG_CRITICAL_THRESHOLD` (default 8).

Critical bugs are posted to the `#dev` Slack channel through an Incoming Webhook (works on the free plan):

1. https://api.slack.com/apps → **Create New App** → **From scratch** → pick your workspace.
2. **Incoming Webhooks** → turn on → **Add New Webhook** → choose `#dev` → copy the URL.
3. Put it in `.env.local` as `SLACK_DEV_WEBHOOK_URL`, restart, then click "Envoyer une alerte de test" in the Issues tab.

One alert per module per hour: later critical reports on the same module are grouped with the first one (`alert_grouped_with`) instead of flooding the channel. If Slack is down, the alert is retried on the next run.

### Measuring the triage

```bash
npm run eval:triage            # with the LLM in .env.local
npm run eval:triage -- --rules # rule-based triage
```

Runs the triage on the 32 annotated demo feedbacks (`simulated-data.ts`) and prints accuracy (bug, request, critical, module), the mistakes and the tokens used.

## Evolutions tab

Feature requests are grouped into **evolutions**: customer needs, with the sources that justify them and a RICE prioritisation (migration `…230000_create_evolutions.sql`).

- **Analysis**: "Lancer l'analyse", or the two daily crons (`vercel.json`, `/api/cron/analyze`). Only requests not analyzed yet are sent to the LLM, by batches of 20, with the list of existing evolutions: each request is attached to an existing evolution or creates a new one. The model never re-reads the history, so the cost stays low and stable. Each run is logged in `analysis_runs` (model, tokens).
- **What the code checks**: every id the model returns (feedbacks, evolutions, catalog), RICE values snapped to the scales, quotes that must come from the message. Values edited by the product owner (`po_edited_fields`) are never overwritten by later analyses.
- **Frequencies** (requests, last 7/30 days, trend, channels, average Trustpilot rating) are computed from the stored sources, not by the LLM. Reach defaults to the number of requests.
- **RICE** = Reach × Impact × Confidence ÷ Effort (person-weeks, shown as XS to XL). Effort is estimated without access to code: the product owner or the team corrects it.
- **Views**: a list sorted by priority, number of requests or recency, filtered by module, with RICE editable on each card; an impact × effort matrix (bubble size = reach). Clicking opens a bottom panel with the need, the sources and the prioritisation.
- Without an LLM key, requests are grouped by keywords (demo only).

On Vercel, set `CRON_SECRET` in the project's environment variables. Without it, the cron route only works in development.

## Demo data for the analysis

```bash
npm run seed:feedbacks                 # 68 raw feedbacks: the app triages them (Issues tab, every minute)
npm run seed:feedbacks -- --triaged    # already triaged with the expected answers: straight to "Lancer l'analyse"
npm run seed:feedbacks -- --reset      # delete seeded feedbacks, all evolutions and analysis runs first
```

24 Trustpilot reviews, 24 Gorgias tickets and 20 emails from `app/issues/_lib/simulated-data.ts`, inserted through the same adapters as the real webhooks and Gmail, with dates spread over the last 50 days. Ids are stable, so reruns insert nothing twice.

Raw mode exercises the real triage, so critical bugs post alerts in `#dev` (one per module per hour).

## Agent tab: rules from the product owner and customer service

`/agent` (migration `…20261127000000_create_agent_rules.sql`) has two sub-tabs, **Tri** and **Analyse**, with two kinds of rules on purpose:

- **Rules applied by the code** (Tri): critical threshold, modules where every bug is critical, keywords that make a bug blocking. They decide what goes to `#dev`; the model can't override them.
- **Instructions in plain text** (Tri and Analyse): added at the end of the system prompt, at most 20 per tab and 3,000 characters in total (they are sent with every call). The model follows them most of the time, not always.

Every triaged feedback (`triage_rules_version`) and every analysis (`analysis_runs.rules_version`) records the version of the rules it used; `agent_rule_snapshots` keeps the content of each version. "Tester sur les 68 feedbacks de démo" replays the triage on the annotated demo data with the current rules and compares with the previous test. "Voir le prompt envoyé au modèle" shows the exact system prompt.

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
- `app/agent/`: the Agent tab (rules); `_lib/rules.ts` the prompt block and versions; `_lib/triage-eval.ts` the test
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

- `modules`: name, description, criticity (1–10), last update date, position
- `features`: same fields, plus `module_id` pointing to its module (deleted with it)

Supabase returns modules with their features nested: `select('*, features(*)')`.

## Before going to production

The save goes through a Server Function that uses the secret key, so for now anyone who can reach the site can change the configuration. Add sign-in (Supabase Auth), check the user in `app/configuration/actions.ts`, then switch reads and writes to the user client in `lib/supabase/server.ts` so RLS applies.
