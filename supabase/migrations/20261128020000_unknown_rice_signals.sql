-- The impact signals can be "unknown" (the messages don't say): the golden
-- dataset can expect it too. evolutions.rice_signals is jsonb, checked in code.
alter table public.golden_evolutions drop constraint if exists golden_evolutions_blocking_check;
alter table public.golden_evolutions add constraint golden_evolutions_blocking_check check (blocking in ('blocking', 'workaround', 'comfort', 'unknown'));
alter table public.golden_evolutions drop constraint if exists golden_evolutions_frequency_check;
alter table public.golden_evolutions add constraint golden_evolutions_frequency_check check (frequency in ('daily', 'weekly', 'occasional', 'unknown'));
alter table public.golden_evolutions drop constraint if exists golden_evolutions_breadth_check;
alter table public.golden_evolutions add constraint golden_evolutions_breadth_check check (breadth in ('team', 'individual', 'unknown'));
