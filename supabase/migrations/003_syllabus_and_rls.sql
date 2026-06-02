-- ============================================================
-- Sprint 3: Syllabus topics, initial cycle, cross-cohort RLS
-- ============================================================

-- ============================================================
-- Additional RLS: cohort members can see each other's profiles
-- ============================================================

-- Drop the single-user policy and replace with cohort-aware one
drop policy if exists "Users can view their own profile" on profiles;

create policy "Users can view their own profile"
  on profiles for select using (id = auth.uid());

create policy "Cohort members can view each other's profiles"
  on profiles for select using (
    exists (
      select 1 from cohort_members cm1
      join cohort_members cm2 on cm2.cohort_id = cm1.cohort_id
      where cm1.user_id = auth.uid()
        and cm2.user_id = profiles.id
        and cm1.status = 'active'
        and cm2.status = 'active'
    )
  );

-- Cohort members can see basic onboarding fields of peers (for transparency)
create policy "Cohort members can view each other's onboarding basics"
  on onboarding for select using (
    user_id = auth.uid()
    or exists (
      select 1 from cohort_members cm1
      join cohort_members cm2 on cm2.cohort_id = cm1.cohort_id
      where cm1.user_id = auth.uid()
        and cm2.user_id = onboarding.user_id
        and cm1.status = 'active'
        and cm2.status = 'active'
    )
  );

-- ============================================================
-- CAT Syllabus Topics (13-week carousel)
-- ============================================================

insert into syllabus_topics (week_index, title, description, sort_order, is_active) values
  (1,  'RC Foundations',            'Reading Comprehension — main idea, inference, and tone', 1, true),
  (2,  'Para Jumbles & Summary',    'VARC — paragraph ordering, sentence exclusion, and para-summary', 2, true),
  (3,  'Tables & Caselets',         'DILR — data interpretation from tables and case-based sets', 3, true),
  (4,  'Graphs & Charts',           'DILR — bar, pie, line graphs and mixed DI', 4, true),
  (5,  'Arithmetic Essentials',     'Quant — ratio, proportion, percentages, time–speed–distance', 5, true),
  (6,  'Algebra & Functions',       'Quant — linear/quadratic equations, functions, inequalities', 6, true),
  (7,  'Geometry & Mensuration',    'Quant — triangles, circles, coordinate geometry, 3D solids', 7, true),
  (8,  'Logical Reasoning',         'DILR — arrangements, sequences, binary logic puzzles', 8, true),
  (9,  'Vocabulary in Context',     'VARC — word meaning, fill-in-the-blanks, critical reasoning', 9, true),
  (10, 'Number Theory',             'Quant — HCF/LCM, remainders, prime factorisation, divisibility', 10, true),
  (11, 'Puzzles & Grid Sets',       'DILR — complex constraint-based grid puzzles', 11, true),
  (12, 'Critical Reasoning',        'VARC — argument structure, assumptions, weakening/strengthening', 12, true),
  (13, 'Full Mock + Analysis',      'Full-length timed mock with post-test sectional analysis', 13, true);

-- ============================================================
-- First cycle — starts today, ends this Sunday
-- ============================================================
-- We calculate the nearest upcoming Sunday as end_date.
-- In production the cycle scheduler (Sprint 4) takes over from here.

do $$
declare
  topic_id uuid;
  days_to_sunday int;
  cycle_start date;
  cycle_end date;
begin
  select id into topic_id from syllabus_topics where week_index = 1;

  cycle_start := current_date;
  -- Days until next Sunday (0 = Sunday already, so add 7 if today is Sunday)
  days_to_sunday := (7 - extract(dow from current_date)::int) % 7;
  if days_to_sunday = 0 then
    days_to_sunday := 7;
  end if;
  cycle_end := current_date + days_to_sunday;

  insert into cycles (topic_id, cycle_index, start_date, end_date)
  values (topic_id, 1, cycle_start, cycle_end)
  on conflict (cycle_index) do nothing;
end $$;
