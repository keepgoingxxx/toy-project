-- The first clip of a user-added video is short (20s), so a 10 minute video has up to 11 clips.
alter table public.user_videos drop constraint user_videos_clips_total_check;
alter table public.user_videos add constraint user_videos_clips_total_check check (clips_total between 1 and 11);
