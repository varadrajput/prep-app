-- ============================================================
-- Sprint 4: Daily check-ins, resources view, Realtime publication
-- ============================================================

-- ============================================================
-- Daily check-ins table (one row per user per cohort per day)
-- ============================================================

create table daily_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  cohort_id uuid not null references cohorts(id) on delete cascade,
  checked_in_at date not null default current_date,
  constraint daily_checkins_unique unique (user_id, cohort_id, checked_in_at)
);

create index idx_daily_checkins_cohort_date
  on daily_checkins(cohort_id, checked_in_at desc);

-- RLS: cohort members can see each other's check-ins
alter table daily_checkins enable row level security;

create policy "Cohort members can read check-ins"
  on daily_checkins for select using (
    exists (
      select 1 from cohort_members cm
      where cm.cohort_id = daily_checkins.cohort_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    )
  );

create policy "Users can insert their own check-in"
  on daily_checkins for insert with check (auth.uid() = user_id);

-- ============================================================
-- View: study_resources enriched with vote counts + user vote state
-- ============================================================

create or replace view study_resources_with_votes as
  select
    sr.*,
    p.display_name as submitter_name,
    coalesce(v.vote_count, 0) as vote_count,
    exists(
      select 1 from resource_votes rv
      where rv.resource_id = sr.id
        and rv.user_id = auth.uid()
    ) as user_has_voted
  from study_resources sr
  left join profiles p on p.id = sr.submitted_by
  left join (
    select resource_id, count(*) as vote_count
    from resource_votes
    group by resource_id
  ) v on v.resource_id = sr.id;

-- ============================================================
-- Enable Realtime broadcasting for the relevant tables
-- ============================================================
-- supabase_realtime publication is created by Supabase automatically.
-- We add the tables we want to broadcast changes for.

alter publication supabase_realtime add table study_resources;
alter publication supabase_realtime add table resource_votes;
alter publication supabase_realtime add table daily_checkins;

-- Full replica identity so Realtime payloads contain the full row
alter table study_resources replica identity full;
alter table resource_votes replica identity full;
alter table daily_checkins replica identity full;
