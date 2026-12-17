-- The video list shows how many sentences each video has without fetching every
-- sentence. The database keeps the count in step with the sentences column.
alter table public.user_videos
  add column sentence_count integer not null
  generated always as (coalesce(jsonb_array_length(sentences), 0)) stored;

-- Listing ready and in-progress videos, newest first.
create index user_videos_status_created_at_idx on public.user_videos (status, created_at desc);
