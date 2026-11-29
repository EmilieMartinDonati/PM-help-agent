-- Finer impact: a monthly frequency (like weekly, no step down), and two
-- signals the reference can expect too: the cost of the workaround and the
-- business stake (each one step up when high).
alter table public.golden_evolutions drop constraint if exists golden_evolutions_frequency_check;
alter table public.golden_evolutions add constraint golden_evolutions_frequency_check check (frequency in ('daily', 'weekly', 'monthly', 'occasional', 'unknown'));
alter table public.golden_evolutions
  add column workaround_cost text not null default 'none' check (workaround_cost in ('none', 'minutes', 'hours_weekly', 'external_or_errors')),
  add column business_stakes text not null default 'none' check (business_stakes in ('none', 'long_wait', 'churn_risk', 'deal_blocked'));

-- The demo needs whose messages describe a costly workaround or a long wait.
update public.golden_evolutions set workaround_cost = 'hours_weekly' where key = 'recurring-tasks';
update public.golden_evolutions set workaround_cost = 'external_or_errors' where key = 'gantt-critical-path';
update public.golden_evolutions set workaround_cost = 'minutes' where key = 'calendar-sync';
update public.golden_evolutions set business_stakes = 'long_wait' where key = 'export-excel-pdf';
