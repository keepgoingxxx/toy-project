-- User-added practice videos: a signed-in user submits a YouTube video, the app
-- server transcribes it with Gemini, and everyone (signed in or not) can practice
-- with the result. One row per YouTube video, shared by all users.
-- See docs/decisions/caption-source.md and docs/specs/user-video-transcription/.
--
-- There is no service key on the server, so the transcription job writes with
-- the session of the user who started it. Policies keep that narrow: only the
-- user who holds the job may write, only until the video is ready.

create table public.user_videos (
  id text not null check (id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  channel text not null,
  duration_sec integer not null check (duration_sec > 0 and duration_sec <= 600),
  status text not null default 'transcribing'
    check (status in ('transcribing', 'ready', 'failed')),
  -- Why the last attempt failed: quota, no_speech, or error.
  failure text check (failure in ('quota', 'no_speech', 'error')),
  clips_total integer not null check (clips_total between 1 and 10),
  clips_done integer not null default 0,
  -- Finished one-minute clips (array of cue arrays, null where not done) so a
  -- retry only transcribes what is missing.
  clips jsonb not null default '[]'::jsonb,
  -- Practice sentences with meanings, filled in when status becomes ready.
  sentences jsonb,
  requested_by uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (id)
);

alter table public.user_videos enable row level security;

revoke all on table public.user_videos from anon, authenticated;

grant select on public.user_videos to anon, authenticated;
grant insert (id, title, channel, duration_sec, clips_total, requested_by) on public.user_videos to authenticated;
grant update (status, failure, clips_done, clips, sentences) on public.user_videos to authenticated;

create policy "Anyone can view user videos"
on public.user_videos for select
to anon, authenticated
using ( true );

create policy "Signed-in users can add a video for themselves"
on public.user_videos for insert
to authenticated
with check ( (select auth.uid()) = requested_by and status = 'transcribing' );

create policy "The job holder can update an unfinished video"
on public.user_videos for update
to authenticated
using ( (select auth.uid()) = requested_by and status <> 'ready' )
with check ( (select auth.uid()) = requested_by );

-- Reuses set_updated_at from create_profiles: keeps created_at, moves updated_at.
create trigger user_videos_set_updated_at
  before update on public.user_videos
  for each row execute function public.set_updated_at();

-- Lets a signed-in user take over a failed video, or one whose job stopped
-- making progress (server restarted mid-job), and start it again.
create function public.claim_user_video(video_id text)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
  claimed boolean;
begin
  if (select auth.uid()) is null then
    return false;
  end if;
  update public.user_videos
  set requested_by = (select auth.uid()), status = 'transcribing', failure = null
  where id = video_id
    and (status = 'failed' or (status = 'transcribing' and updated_at < now() - interval '10 minutes'))
  returning true into claimed;
  return coalesce(claimed, false);
end;
$$;

revoke execute on function public.claim_user_video(text) from public, anon;
grant execute on function public.claim_user_video(text) to authenticated;
