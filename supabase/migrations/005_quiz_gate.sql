-- ============================================================
-- Sprint 5: Seed quiz for Week 1, wire cycle, Realtime for quiz_attempts
-- ============================================================

-- Seed an external quiz for Week 1 (RC Foundations)
-- In production, replace external_url with a real quiz link per topic.
do $$
declare
  topic_id uuid;
  quiz_id  uuid;
begin
  select id into topic_id from syllabus_topics where week_index = 1;

  insert into quizzes (topic_id, source, pass_threshold, external_url, question_count)
  values (topic_id, 'external', 70, 'https://www.indiabix.com/verbal-ability/reading-comprehension/', 20)
  returning id into quiz_id;

  -- Wire the quiz to the current cycle 1
  update cycles set quiz_id = quiz_id where cycle_index = 1 and quiz_id is null;
end $$;

-- Enable Realtime broadcasting for quiz_attempts
-- (so the live X/N pass tracker works without polling)
alter publication supabase_realtime add table quiz_attempts;
alter table quiz_attempts replica identity full;

-- Also enable for cohort_bonuses (Sprint 5 celebration screen)
alter publication supabase_realtime add table cohort_bonuses;
alter table cohort_bonuses replica identity full;
