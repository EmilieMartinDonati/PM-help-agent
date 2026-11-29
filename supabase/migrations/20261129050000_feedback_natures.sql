-- Triage in four natures, which can add up: bug, feature request (existing),
-- usage question and opinion (new), plus a churn risk with the sentence
-- that shows it. Feedbacks triaged before keep false until triaged again.

alter table public.feedbacks
  -- "How do I…?", where to find something, account or billing questions.
  add column is_usage_question boolean not null default false,
  -- An overall judgment of the product or the service: praise, disappointment, price, support.
  add column is_opinion boolean not null default false,
  -- The customer says or clearly implies they may leave: cancel, not renew, switch tool.
  add column churn_risk boolean not null default false,
  -- The words of the message that show it.
  add column churn_signal text;

create index feedbacks_churn_risk_idx on public.feedbacks (received_at desc) where churn_risk;

-- Expected triage of the reference feedbacks.
alter table public.golden_feedbacks
  add column expected_usage boolean not null default false,
  add column expected_opinion boolean not null default false,
  add column expected_churn boolean not null default false;

-- The demo reference feedbacks, annotated (the ones that were loaded from the demo data).
update public.golden_feedbacks set expected_usage = true where id in ('gg-05', 'gg-11', 'em-17');
update public.golden_feedbacks set expected_opinion = true where id in ('tp-01', 'tp-03', 'tp-06', 'tp-11', 'tp-12', 'tp-16', 'gg-22', 'em-03', 'em-06', 'em-20');
update public.golden_feedbacks set expected_churn = true where id in ('tp-22', 'em-11');
