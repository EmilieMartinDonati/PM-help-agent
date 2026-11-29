-- Topics for every nature: bugs, usage questions and opinions are grouped
-- too (feature requests keep going through the evolutions analysis).
--   * bugs: 5 minutes after they arrive, then one #dev alert per topic;
--   * usage questions and opinions: twice a day, or with "Regrouper".

-- When each nature of a feedback was grouped into a topic (requests: `analyzed`).
-- Set before the LLM call (a claim), cleared if the grouping fails.
alter table public.feedbacks
  add column bug_grouped_at timestamptz,
  add column usage_grouped_at timestamptz,
  add column opinion_grouped_at timestamptz;

create index feedbacks_bugs_to_group_idx on public.feedbacks (triaged_at) where is_bug and bug_grouped_at is null;
create index feedbacks_usage_to_group_idx on public.feedbacks (received_at) where is_usage_question and usage_grouped_at is null;
create index feedbacks_opinions_to_group_idx on public.feedbacks (received_at) where is_opinion and opinion_grouped_at is null;

-- Opinions: the tone of each feedback on the topic.
alter table public.topic_feedbacks
  add column tone text check (tone in ('positive', 'negative', 'mixed'));

-- Bugs: when the last #dev alert for this topic went out (one per topic and per day).
alter table public.topics
  add column alerted_at timestamptz;
