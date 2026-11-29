-- The product owner now corrects the final impact and confidence directly
-- (the signals stay correctable behind the "A/B" button). po_overrides.impact
-- and po_overrides.confidence hold those values; the journal accepts them.
alter table public.rice_corrections drop constraint rice_corrections_field_check;
alter table public.rice_corrections add constraint rice_corrections_field_check
  check (field in ('blocking', 'frequency', 'breadth', 'clarity', 'agreement', 'impact', 'confidence', 'effort', 'reach', 'alignment'));
