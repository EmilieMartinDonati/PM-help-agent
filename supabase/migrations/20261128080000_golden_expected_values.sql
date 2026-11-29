-- The expected impact and confidence of each reference need, kept as values.
-- Until now they were computed from the expected signals with the current
-- rules: a change of the rules then changed the reference too, and the
-- evaluation could not see its effect. null = filled once by the app with
-- the rules in force at that moment (then editable in Qualité → Jeu de référence).
alter table public.golden_evolutions
  add column expected_impact numeric check (expected_impact in (0.25, 0.5, 1, 2, 3)),
  add column expected_confidence numeric check (expected_confidence in (0.5, 0.8, 1));
