-- The clarity of the need is judged request by request (RICE call), kept on
-- the link, and the code derives the clarity of the evolution from all of
-- them. null = linked by an older analysis.
alter table public.evolution_feedbacks
  add column clarity text check (clarity in ('explicit', 'partial', 'solution_only'));
