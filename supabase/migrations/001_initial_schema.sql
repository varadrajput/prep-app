-- ============================================================
-- Sprint 1: Full schema migration + RLS policies
-- ============================================================

-- Extensions
create extension if not exists "pgcrypto";

-- ============================================================
-- ENUMS
-- ============================================================

create type prep_intensity as enum ('casual', 'serious', 'intense');
create type subscription_status as enum ('active', 'paused', 'cancelled', 'past_due');
create type cohort_status as enum ('forming', 'active', 'archived');
create type member_status as enum ('active', 'swapped_out', 'left');
create type member_role as enum ('member', 'founder');
create type resource_type as enum ('video', 'article', 'pdf_link', 'other');
create type quiz_source as enum ('external', 'peer', 'embedded');
create type unlock_method as enum ('passed_gate', 'manual');
create type bonus_type as enum ('all_pass_multiplier', 'badge', 'elite_access');
create type reputation_tier as enum ('bronze', 'silver', 'gold', 'elite');
create type reputation_source as enum ('quiz', 'peer', 'group_bonus', 'seed');
create type swap_status as enum ('pending', 'scheduled', 'fulfilled', 'cancelled');
create type matching_pool_status as enum ('waiting', 'matched', 'expired');
create type matching_pool_source as enum ('new_signup', 'swap');

-- ============================================================
-- IDENTITY & PROFILE
-- ============================================================

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  email text not null,
  timezone text,
  created_at timestamptz not null default now()
);

create table onboarding (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  target_percentile numeric,
  target_colleges text[],
  baseline_score int,
  baseline_percentile numeric,
  -- Fixed 21-slot grid: array of {day: 0-6, block: 0-2}
  schedule_slots jsonb,
  prep_intensity prep_intensity,
  completed_at timestamptz,
  constraint onboarding_user_unique unique (user_id)
);

-- ============================================================
-- SUBSCRIPTIONS
-- ============================================================

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  razorpay_subscription_id text not null,
  status subscription_status not null,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  constraint subscriptions_razorpay_unique unique (razorpay_subscription_id)
);

create index idx_subscriptions_user_status on subscriptions(user_id, status);

-- ============================================================
-- SYLLABUS (Rolling Carousel)
-- ============================================================

create table syllabus_topics (
  id uuid primary key default gen_random_uuid(),
  week_index int not null,
  title text not null,
  description text,
  sort_order int not null,
  is_active boolean not null default true,
  constraint syllabus_topics_week_sort_unique unique (week_index, sort_order)
);

create table cycles (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references syllabus_topics(id),
  cycle_index int not null,
  start_date date not null,
  end_date date not null,
  quiz_id uuid, -- FK to quizzes added after quizzes table
  constraint cycles_index_unique unique (cycle_index)
);

-- ============================================================
-- COHORTS
-- ============================================================

create table cohorts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status cohort_status not null default 'forming',
  created_at timestamptz not null default now(),
  current_cycle_id uuid references cycles(id),
  max_size int not null default 6
);

create table cohort_members (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references cohorts(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  status member_status not null default 'active',
  role member_role not null default 'member',
  -- A user can only have one active membership at a time
  constraint cohort_members_user_active_unique unique (user_id, status)
    deferrable initially deferred
);

create index idx_cohort_members_cohort on cohort_members(cohort_id);
create index idx_cohort_members_user on cohort_members(user_id);

-- ============================================================
-- SHARED STUDY MATERIALS
-- ============================================================

create table study_resources (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references cohorts(id) on delete cascade,
  cycle_id uuid not null references cycles(id),
  submitted_by uuid not null references profiles(id),
  url text not null,
  resource_type resource_type not null,
  title text not null,
  created_at timestamptz not null default now()
);

create index idx_study_resources_cohort_cycle on study_resources(cohort_id, cycle_id);

create table resource_votes (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references study_resources(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint resource_votes_unique unique (resource_id, user_id)
);

-- ============================================================
-- QUIZZES & PROGRESSION
-- ============================================================

create table quizzes (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references syllabus_topics(id),
  source quiz_source not null,
  pass_threshold numeric not null default 70,
  external_url text,
  question_count int
);

-- Back-fill FK from cycles to quizzes
alter table cycles add constraint cycles_quiz_id_fk
  foreign key (quiz_id) references quizzes(id);

create table quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes(id),
  cycle_id uuid not null references cycles(id),
  user_id uuid not null references profiles(id) on delete cascade,
  cohort_id uuid not null references cohorts(id),
  score numeric not null,
  passed boolean not null,
  attempted_at timestamptz not null default now()
);

create index idx_quiz_attempts_user_cycle on quiz_attempts(user_id, cycle_id);
create index idx_quiz_attempts_cohort_cycle on quiz_attempts(cohort_id, cycle_id);

create table topic_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  topic_id uuid not null references syllabus_topics(id),
  unlock_method unlock_method not null,
  unlocked_at timestamptz not null default now(),
  constraint topic_unlocks_unique unique (user_id, topic_id)
);

-- ============================================================
-- COOPERATIVE BONUS & STREAKS
-- ============================================================

create table streaks (
  user_id uuid primary key references profiles(id) on delete cascade,
  current_streak int not null default 0,
  longest_streak int not null default 0,
  last_active_cycle_id uuid references cycles(id),
  protection_tokens int not null default 0
);

create table cohort_bonuses (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references cohorts(id),
  cycle_id uuid not null references cycles(id),
  bonus_type bonus_type not null,
  awarded_at timestamptz not null default now(),
  constraint cohort_bonuses_unique unique (cohort_id, cycle_id, bonus_type)
);

-- ============================================================
-- REPUTATION — Momentum Score ladder
-- ============================================================

create table peer_ratings (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references cycles(id),
  cohort_id uuid not null references cohorts(id),
  rater_id uuid not null references profiles(id) on delete cascade,
  ratee_id uuid not null references profiles(id) on delete cascade,
  score int not null check (score between 1 and 5),
  created_at timestamptz not null default now(),
  -- One rating per rater→ratee per cycle; self-rating blocked at app layer
  constraint peer_ratings_unique unique (cycle_id, rater_id, ratee_id)
);

create table reputation_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  cycle_id uuid not null references cycles(id),
  source reputation_source not null,
  points numeric not null,
  created_at timestamptz not null default now()
);

create index idx_reputation_events_user on reputation_events(user_id, created_at desc);

create table reputation (
  user_id uuid primary key references profiles(id) on delete cascade,
  momentum_score numeric not null default 0,
  career_points numeric not null default 0,
  tier reputation_tier not null default 'bronze',
  peak_tier reputation_tier not null default 'bronze',
  last_recomputed_at timestamptz not null default now()
);

-- ============================================================
-- ESCAPE HATCH — Swap Requests
-- ============================================================

create table swap_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  current_cohort_id uuid not null references cohorts(id),
  reason text not null,
  status swap_status not null default 'pending',
  requested_at timestamptz not null default now(),
  effective_cycle_id uuid references cycles(id),
  resolved_at timestamptz
);

create index idx_swap_requests_user on swap_requests(user_id, status);

-- ============================================================
-- MATCHING POOL
-- ============================================================

create table matching_pool (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  status matching_pool_status not null default 'waiting',
  entered_at timestamptz not null default now(),
  source matching_pool_source not null
);

create index idx_matching_pool_status on matching_pool(status, entered_at);

-- ============================================================
-- TRIGGER: auto-create profile on signup
-- ============================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email);

  insert into public.streaks (user_id)
  values (new.id);

  insert into public.reputation (user_id)
  values (new.id);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

alter table profiles enable row level security;
alter table onboarding enable row level security;
alter table subscriptions enable row level security;
alter table syllabus_topics enable row level security;
alter table cycles enable row level security;
alter table cohorts enable row level security;
alter table cohort_members enable row level security;
alter table study_resources enable row level security;
alter table resource_votes enable row level security;
alter table quizzes enable row level security;
alter table quiz_attempts enable row level security;
alter table topic_unlocks enable row level security;
alter table streaks enable row level security;
alter table cohort_bonuses enable row level security;
alter table peer_ratings enable row level security;
alter table reputation_events enable row level security;
alter table reputation enable row level security;
alter table swap_requests enable row level security;
alter table matching_pool enable row level security;

-- profiles
create policy "Users can view their own profile"
  on profiles for select using (auth.uid() = id);

create policy "Users can update their own profile"
  on profiles for update using (auth.uid() = id);

-- onboarding
create policy "Users can manage their own onboarding"
  on onboarding for all using (auth.uid() = user_id);

-- subscriptions
create policy "Users can view their own subscriptions"
  on subscriptions for select using (auth.uid() = user_id);

-- syllabus_topics — public read (all authenticated users)
create policy "Authenticated users can read syllabus"
  on syllabus_topics for select using (auth.role() = 'authenticated');

-- cycles — public read
create policy "Authenticated users can read cycles"
  on cycles for select using (auth.role() = 'authenticated');

-- quizzes — public read
create policy "Authenticated users can read quizzes"
  on quizzes for select using (auth.role() = 'authenticated');

-- cohorts — members only
create policy "Cohort members can read their cohort"
  on cohorts for select using (
    exists (
      select 1 from cohort_members cm
      where cm.cohort_id = cohorts.id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    )
  );

-- cohort_members
create policy "Members can read their cohort's members"
  on cohort_members for select using (
    exists (
      select 1 from cohort_members cm
      where cm.cohort_id = cohort_members.cohort_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    )
  );

-- study_resources — cohort members only
create policy "Cohort members can read resources"
  on study_resources for select using (
    exists (
      select 1 from cohort_members cm
      where cm.cohort_id = study_resources.cohort_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    )
  );

create policy "Cohort members can insert resources"
  on study_resources for insert with check (
    auth.uid() = submitted_by
    and exists (
      select 1 from cohort_members cm
      where cm.cohort_id = study_resources.cohort_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    )
  );

-- resource_votes — cohort members only
create policy "Cohort members can manage votes"
  on resource_votes for all using (
    auth.uid() = user_id
    and exists (
      select 1 from study_resources sr
      join cohort_members cm on cm.cohort_id = sr.cohort_id
      where sr.id = resource_votes.resource_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    )
  );

-- quiz_attempts — cohort members only
create policy "Cohort members can read quiz attempts"
  on quiz_attempts for select using (
    exists (
      select 1 from cohort_members cm
      where cm.cohort_id = quiz_attempts.cohort_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    )
  );

create policy "Users can insert their own quiz attempts"
  on quiz_attempts for insert with check (auth.uid() = user_id);

-- topic_unlocks — own rows
create policy "Users can read their own topic unlocks"
  on topic_unlocks for select using (auth.uid() = user_id);

-- streaks — own rows
create policy "Users can read their own streak"
  on streaks for select using (auth.uid() = user_id);

-- cohort_bonuses — cohort members only
create policy "Cohort members can read bonuses"
  on cohort_bonuses for select using (
    exists (
      select 1 from cohort_members cm
      where cm.cohort_id = cohort_bonuses.cohort_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    )
  );

-- peer_ratings — cohort members only; can only see own submitted ratings
create policy "Users can read their own ratings"
  on peer_ratings for select using (auth.uid() = rater_id);

create policy "Cohort members can insert peer ratings"
  on peer_ratings for insert with check (
    auth.uid() = rater_id
    and auth.uid() != ratee_id -- no self-rating
    and exists (
      select 1 from cohort_members cm
      where cm.cohort_id = peer_ratings.cohort_id
        and cm.user_id = auth.uid()
        and cm.status = 'active'
    )
  );

-- reputation_events — own rows
create policy "Users can read their own reputation events"
  on reputation_events for select using (auth.uid() = user_id);

-- reputation — own row, cohort members can see each other's tier (not full score)
create policy "Users can read their own reputation"
  on reputation for select using (auth.uid() = user_id);

create policy "Cohort members can read each other's tier"
  on reputation for select using (
    exists (
      select 1 from cohort_members cm1
      join cohort_members cm2 on cm2.cohort_id = cm1.cohort_id
      where cm1.user_id = auth.uid()
        and cm2.user_id = reputation.user_id
        and cm1.status = 'active'
        and cm2.status = 'active'
    )
  );

-- swap_requests — own rows
create policy "Users can manage their own swap requests"
  on swap_requests for all using (auth.uid() = user_id);

-- matching_pool — own row
create policy "Users can read their own pool status"
  on matching_pool for select using (auth.uid() = user_id);
