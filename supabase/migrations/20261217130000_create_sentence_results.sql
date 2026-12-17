-- Sentence results: the latest result of each sentence a signed-in user checked,
-- readable and writable only by its owner. Devices still keep their own
-- progress in localStorage; this table only feeds the account's missed-sentence
-- page. A sentence is identified by video, position, and its text, so a changed
-- caption file can be told apart from the one the user practiced.

create table public.sentence_results (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  video_id text not null,
  sentence_index integer not null check (sentence_index >= 0),
  sentence_text text not null,
  correct boolean not null,
  missed integer[] not null default '{}',
  hint boolean not null default false,
  revealed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (user_id, video_id, sentence_index)
);

-- The missed-sentence page reads only wrong sentences of one user.
create index sentence_results_user_missed_idx
  on public.sentence_results (user_id, video_id, sentence_index)
  where not correct;

alter table public.sentence_results enable row level security;

-- Supabase default privileges can give anon and authenticated full access to
-- new tables in public. Reset them and grant only what an upsert needs.
revoke all on table public.sentence_results from anon, authenticated;

grant select, insert on public.sentence_results to authenticated;
-- PostgREST upserts set every column in the payload, the key columns included.
-- user_id is left out of the payload and comes from the default, auth.uid().
grant update (video_id, sentence_index, sentence_text, correct, missed, hint, revealed) on public.sentence_results to authenticated;

create policy "Users can view their own sentence results"
on public.sentence_results for select
to authenticated
using ( (select auth.uid()) = user_id );

create policy "Users can add their own sentence results"
on public.sentence_results for insert
to authenticated
with check ( (select auth.uid()) = user_id );

create policy "Users can update their own sentence results"
on public.sentence_results for update
to authenticated
using ( (select auth.uid()) = user_id )
with check ( (select auth.uid()) = user_id );

-- Reuses the trigger function from create_profiles.
create trigger sentence_results_set_updated_at
  before update on public.sentence_results
  for each row execute function public.set_updated_at();
