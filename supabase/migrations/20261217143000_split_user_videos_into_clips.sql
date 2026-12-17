-- User-added videos are now transcribed one minute at a time, a clip ahead of
-- where people are practicing, instead of all at once. Each clip is its own row
-- so two users never make the same clip and a failure only affects that clip.
-- The all-at-once table from earlier today held no data yet; replace it.
-- See docs/specs/user-video-transcription/.

drop function if exists public.claim_user_video(text);
drop table if exists public.user_videos;

create table public.user_videos (
  id text not null check (id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  channel text not null,
  duration_sec integer not null check (duration_sec > 0 and duration_sec <= 600),
  clips_total integer not null check (clips_total between 1 and 10),
  requested_by uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),

  primary key (id)
);

create table public.user_video_clips (
  video_id text not null references public.user_videos on delete cascade,
  idx integer not null check (idx between 0 and 9),
  status text not null default 'making' check (status in ('making', 'ready', 'failed')),
  -- Why the last attempt failed: quota, or error.
  failure text check (failure in ('quota', 'error')),
  -- Practice sentences (with meanings) that start inside this clip's minute.
  sentences jsonb not null default '[]'::jsonb,
  sentence_count integer not null generated always as (jsonb_array_length(sentences)) stored,
  requested_by uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (video_id, idx)
);

create index user_videos_created_at_idx on public.user_videos (created_at desc);

alter table public.user_videos enable row level security;
alter table public.user_video_clips enable row level security;

revoke all on table public.user_videos from anon, authenticated;
revoke all on table public.user_video_clips from anon, authenticated;

grant select on public.user_videos to anon, authenticated;
grant insert (id, title, channel, duration_sec, clips_total, requested_by) on public.user_videos to authenticated;
grant select on public.user_video_clips to anon, authenticated;
-- Clip rows are created only through claim_user_video_clip below.
grant update (status, failure, sentences) on public.user_video_clips to authenticated;

create policy "Anyone can view user videos"
on public.user_videos for select
to anon, authenticated
using ( true );

create policy "Signed-in users can add a video for themselves"
on public.user_videos for insert
to authenticated
with check ( (select auth.uid()) = requested_by );

create policy "Anyone can view clips"
on public.user_video_clips for select
to anon, authenticated
using ( true );

create policy "The clip holder can finish a clip being made"
on public.user_video_clips for update
to authenticated
using ( (select auth.uid()) = requested_by and status = 'making' )
with check ( (select auth.uid()) = requested_by );

-- Reuses set_updated_at from create_profiles: keeps created_at, moves updated_at.
create trigger user_video_clips_set_updated_at
  before update on public.user_video_clips
  for each row execute function public.set_updated_at();

-- Makes the signed-in user the maker of one clip: a clip nobody started, one
-- that failed, or one whose maker stopped (server restarted mid-clip).
-- Returns false when someone else is already making it or it is done.
create function public.claim_user_video_clip(p_video_id text, p_idx integer)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  claimed boolean;
begin
  if me is null then
    return false;
  end if;
  if not exists (
    select 1 from public.user_videos v where v.id = p_video_id and p_idx >= 0 and p_idx < v.clips_total
  ) then
    return false;
  end if;

  insert into public.user_video_clips (video_id, idx, requested_by)
  values (p_video_id, p_idx, me)
  on conflict (video_id, idx) do update
  set requested_by = me, status = 'making', failure = null
  where public.user_video_clips.status = 'failed'
     or (public.user_video_clips.status = 'making'
         and public.user_video_clips.updated_at < now() - interval '3 minutes')
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

revoke execute on function public.claim_user_video_clip(text, integer) from public, anon;
grant execute on function public.claim_user_video_clip(text, integer) to authenticated;
