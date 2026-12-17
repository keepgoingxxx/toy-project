-- Deploy the explicit column lists in catalog.ts before restricting SELECT.
alter table public.user_videos
  drop constraint user_videos_requested_by_fkey,
  alter column requested_by drop not null,
  add constraint user_videos_requested_by_fkey foreign key (requested_by)
    references auth.users(id) on delete set null;

alter table public.user_video_clips
  drop constraint user_video_clips_requested_by_fkey,
  alter column requested_by drop not null,
  add constraint user_video_clips_requested_by_fkey foreign key (requested_by)
    references auth.users(id) on delete set null;

-- Give up an unfinished claim immediately if its owner leaves. Ready captions stay intact.
create function public.release_deleted_clip_owner()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.status := 'failed';
  new.failure := 'error';
  return new;
end;
$$;
revoke execute on function public.release_deleted_clip_owner() from public, anon, authenticated;
create trigger release_deleted_clip_owner before update of requested_by on public.user_video_clips
for each row when (new.requested_by is null and old.status = 'making')
execute function public.release_deleted_clip_owner();

revoke select on public.user_videos, public.user_video_clips from public, anon, authenticated;
grant select (id, title, channel, duration_sec, clips_total, created_at, merged_sentence_count)
  on public.user_videos to anon, authenticated;
grant select (video_id, idx, status, failure, sentences, sentence_count, created_at, updated_at)
  on public.user_video_clips to anon, authenticated;

create index user_videos_requested_by_idx on public.user_videos(requested_by);
create index user_video_clips_requested_by_idx on public.user_video_clips(requested_by);
create index saved_words_user_page_idx on public.saved_words(user_id, created_at desc, id desc);
drop index public.saved_words_user_created_idx;
