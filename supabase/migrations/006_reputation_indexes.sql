-- ============================================================
-- Sprint 6: Indexes for efficient reputation queries + Realtime
-- ============================================================

-- For rolling-window momentum recomputation (join cycles table by user)
create index if not exists idx_reputation_events_user_cycle
  on reputation_events(user_id, cycle_id);

-- For reciprocity detection across cycles
create index if not exists idx_peer_ratings_rater_ratee
  on peer_ratings(rater_id, ratee_id, cycle_id);

-- Realtime on reputation so dashboard can react to tier changes
alter publication supabase_realtime add table reputation;
alter table reputation replica identity full;
