-- Saved words: words or phrases a signed-in user added to their word list while
-- practicing, with the meaning they had in that sentence. Readable, addable, and
-- removable only by the owner. A word is kept per sentence, so the same word from
-- two sentences is two entries with their own meanings.

create table public.saved_words (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  word text not null check (length(word) between 1 and 200),
  meaning text not null default '',
  video_id text not null,
  sentence_index integer not null check (sentence_index >= 0),
  sentence_text text not null,
  sentence_ko text not null default '',
  created_at timestamptz not null default now(),

  unique (user_id, video_id, sentence_index, word)
);

-- The word list page reads one user's words, newest first.
create index saved_words_user_created_idx
  on public.saved_words (user_id, created_at desc);

alter table public.saved_words enable row level security;

-- Supabase default privileges can give anon and authenticated full access to
-- new tables in public. Reset them and grant only what the word list needs.
revoke all on table public.saved_words from anon, authenticated;

grant select, delete on public.saved_words to authenticated;
-- user_id is left out and comes from the default, auth.uid(); RLS checks it too.
grant insert (word, meaning, video_id, sentence_index, sentence_text, sentence_ko) on public.saved_words to authenticated;

create policy "Users can view their own saved words"
on public.saved_words for select
to authenticated
using ( (select auth.uid()) = user_id );

create policy "Users can add their own saved words"
on public.saved_words for insert
to authenticated
with check ( (select auth.uid()) = user_id );

create policy "Users can remove their own saved words"
on public.saved_words for delete
to authenticated
using ( (select auth.uid()) = user_id );
