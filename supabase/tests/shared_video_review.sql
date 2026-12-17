-- Run in a disposable migrated database as the migration owner.
begin;
insert into auth.users(id, email) values
  ('10000000-0000-0000-0000-000000000001','test1@example.invalid'),
  ('10000000-0000-0000-0000-000000000002','test2@example.invalid');
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000001';
insert into public.user_videos(id,title,channel,duration_sec,clips_total)
values ('reviewtest1','Test','Test',80,2),('reviewtest2','Test','Test',20,1);
select public.claim_user_video_clip('reviewtest1',0);
select public.claim_user_video_clip('reviewtest2',0);
update public.user_video_clips set status='ready',
 sentences='[{"text":"Hello.","ko":"안녕","start":19,"end":21}]'
 where video_id='reviewtest1' and idx=0;
set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000002';
select public.claim_user_video_clip('reviewtest1',1);
update public.user_video_clips set status='ready',
 sentences='[{"text":"Hello.","start":20,"end":21},{"text":"Bye.","ko":"잘 가","start":25,"end":26},{"text":"Bye.","ko":"다시 안녕","start":31,"end":32}]'
 where video_id='reviewtest1' and idx=1;
reset role;
delete from auth.users where id='10000000-0000-0000-0000-000000000001';
do $$
declare
  r text;
  t text;
begin
  foreach r in array array['anon','authenticated'] loop
    foreach t in array array['public.user_videos','public.user_video_clips'] loop
      if has_column_privilege(r,t,'requested_by','select') then raise exception '등록자 노출'; end if;
    end loop;
  end loop;
  if (select merged_sentence_count from public.user_videos where id='reviewtest1') is distinct from 3
    then raise exception '공유 영상 삭제 또는 집계 불일치'; end if;
  if (select count(*) from public.user_video_clips where video_id='reviewtest1' and status='ready') <> 2
    then raise exception '공유 자막 삭제'; end if;
end;
$$;
set local role authenticated;
do $$
declare
  actual text[];
begin
  if not public.claim_user_video_clip('reviewtest2',0) then raise exception '선점 해제 실패'; end if;
  select array_agg(coalesce(matched_index::text || ko,'missing') order by item) into actual
  from public.review_sentences('[
    {"video_id":"reviewtest1","sentence_index":9,"sentence_text":"Bye."},
    {"video_id":"reviewtest1","sentence_index":2,"sentence_text":"Bye."},
    {"video_id":"reviewtest1","sentence_index":0,"sentence_text":"Gone."}
  ]');
  if actual is distinct from array['1잘 가','2다시 안녕','missing'] then raise exception '복습 결과 불일치 %', actual; end if;
end;
$$;
rollback;
