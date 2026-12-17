-- A 600s video consists of a 20s intro and up to ten more clips.
alter table public.user_video_clips drop constraint user_video_clips_idx_check;
alter table public.user_video_clips add constraint user_video_clips_idx_check check (idx between 0 and 10);

alter table public.user_videos add column merged_sentence_count integer
  check (merged_sentence_count >= 0);

-- Mirror joinClips: compare only against the previous two accepted sentences
-- as they stood at the start of this clip. Never rewrite the saved subtitles.
create function public.count_merged_sentences(vid text, expected integer)
returns integer language plpgsql stable set search_path = '' as $$
declare
  clip record;
  sentence jsonb;
  prior jsonb;
  tail jsonb[] := '{}';
  boundary jsonb[];
  total integer := 0;
  last_start numeric;
  x text;
  y text;
begin
  if (select count(*) from public.user_video_clips
      where video_id = vid and status = 'ready' and idx < expected) <> expected then
    return null;
  end if;
  for clip in select sentences from public.user_video_clips
              where video_id = vid and idx < expected order by idx loop
    boundary := tail;
    last_start := (boundary[1]->>'start')::numeric;
    <<candidate>>
    for sentence in select value from jsonb_array_elements(clip.sentences) loop
      continue when (sentence->>'start')::numeric < last_start;
      foreach prior in array boundary loop
        continue when (sentence->>'start')::numeric > (prior->>'end')::numeric + 2;
        x := trim(regexp_replace(regexp_replace(lower(prior->>'text'), '[^a-z0-9'' ]', '', 'g'), ' +', ' ', 'g'));
        y := trim(regexp_replace(regexp_replace(lower(sentence->>'text'), '[^a-z0-9'' ]', '', 'g'), ' +', ' ', 'g'));
        continue candidate when x = y or (least(length(x), length(y)) >= 12
          and (strpos(x,y) > 0 or strpos(y,x) > 0));
      end loop;
      tail := array_prepend(sentence, tail[1:1]);
      total := total + 1;
    end loop;
  end loop;
  return total;
end;
$$;

create function public.refresh_merged_sentence_count()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  vid text := coalesce(new.video_id, old.video_id);
  expected integer;
begin
  -- Serialize finalization if the last two clips finish together.
  select clips_total into expected from public.user_videos where id = vid for update;
  if found then
    update public.user_videos
    set merged_sentence_count = public.count_merged_sentences(vid, expected)
    where id = vid;
  end if;
  return null;
end;
$$;

revoke execute on function public.count_merged_sentences(text, integer) from public, anon, authenticated;
revoke execute on function public.refresh_merged_sentence_count() from public, anon, authenticated;

create trigger refresh_merged_sentence_count
after insert or update of status, sentences or delete on public.user_video_clips
for each row execute function public.refresh_merged_sentence_count();

update public.user_videos set merged_sentence_count = public.count_merged_sentences(id, clips_total);
