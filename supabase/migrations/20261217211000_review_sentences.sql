-- Use the same boundary deduplication for counts and review links, including
-- the contiguous ready prefix of a partially transcribed video.
create function public.merged_review_rows(vid text, expected integer)
returns table(sentence_index integer, sentence_text text, ko text)
language plpgsql stable security invoker set search_path = '' as $$
declare
  next_clip integer := 0;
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
  for clip in select idx, status, sentences from public.user_video_clips
              where video_id = vid and idx < expected order by idx loop
    exit when clip.idx <> next_clip or clip.status <> 'ready';
    next_clip := next_clip + 1;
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
      sentence_index := total;
      sentence_text := sentence->>'text';
      ko := sentence->>'ko';
      return next;
      total := total + 1;
    end loop;
  end loop;
end;
$$;

create or replace function public.count_merged_sentences(vid text, expected integer)
returns integer language sql stable set search_path = '' as $$
  select case when (select count(*) from public.user_video_clips
    where video_id = vid and status = 'ready' and idx < expected) = expected
    then (select count(*)::integer from public.merged_review_rows(vid, expected)) end;
$$;

-- Expand each video once. Return one match per requested sentence, preferring
-- the original index and then the earliest matching text if captions moved.
create function public.review_sentences(p_rows jsonb)
returns table(item integer, title text, matched_index integer, ko text)
language sql stable security invoker set search_path = '' as $$
  with requests as materialized (
    select (ord - 1)::integer as item, obj->>'video_id' as vid,
      (obj->>'sentence_index')::integer as idx, obj->>'sentence_text' as txt
    from jsonb_array_elements(p_rows) with ordinality as r(obj, ord)
    limit 50
  ), captions as materialized (
    select v.id, s.* from (select distinct vid from requests) ids
    join public.user_videos v on v.id = ids.vid
    cross join lateral public.merged_review_rows(v.id, v.clips_total) s
  )
  select distinct on (r.item) r.item, v.title, c.sentence_index, c.ko
  from requests r join public.user_videos v on v.id = r.vid
  left join captions c on c.id = r.vid and c.sentence_text = r.txt
  order by r.item, (c.sentence_index = r.idx) desc, c.sentence_index;
$$;

revoke execute on function public.merged_review_rows(text,integer), public.review_sentences(jsonb)
  from public, anon;
grant execute on function public.merged_review_rows(text,integer), public.review_sentences(jsonb)
  to authenticated;
