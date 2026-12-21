-- Run once. Provision the administrator privately by immutable auth.users.id.
begin;
lock table auth.users in share row exclusive mode;
create table public.member_access (
  user_id uuid primary key references auth.users on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','admin')),
  approved_at timestamptz,
  approved_by uuid
);
alter table public.member_access enable row level security;
revoke all on public.member_access from public, anon, authenticated;
insert into public.member_access(user_id,status)
select id,'approved' from auth.users where not is_anonymous;

create function public.queue_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.member_access(user_id) values(new.id) on conflict do nothing;
  return new;
end $$;
revoke all on function public.queue_member() from public, anon, authenticated;
create trigger queue_member after insert or update of is_anonymous on auth.users
for each row when (not new.is_anonymous) execute function public.queue_member();

create function public.membership_status() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select status from public.member_access where user_id=auth.uid()),'pending')
$$;
create function public.pending_members() returns table(user_id uuid,email text,requested_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.id,u.email::text,u.created_at from public.member_access m
  join auth.users u on u.id=m.user_id
  where (select public.membership_status())='admin' and m.status='pending'
  order by u.created_at
$$;
create function public.approve_member(target uuid, expected_email text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if public.membership_status()<>'admin' then raise insufficient_privilege; end if;
  update public.member_access m set status='approved',approved_at=now(),approved_by=auth.uid()
  from auth.users u where m.user_id=target and m.status='pending'
    and u.id=m.user_id and u.email=expected_email;
  return found;
end $$;
revoke all on function public.membership_status(),public.pending_members(),public.approve_member(uuid,text) from public,anon;
grant execute on function public.membership_status(),public.pending_members(),public.approve_member(uuid,text) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['profiles','saved_words','sentence_results','user_videos','user_video_clips'] loop
    execute format('create policy membership_required on public.%I as restrictive for all to authenticated using ((select public.membership_status()) in (''approved'',''admin''))',t);
  end loop;
end $$;
-- The clip claim RPC runs with owner privileges and needs its own check.
do $$
declare src text := pg_get_functiondef('public.claim_user_video_clip(text,integer)'::regprocedure);
begin
  if position('if me is null then' in lower(src))=0 then raise exception 'Check claim RPC'; end if;
  execute regexp_replace(src,'if me is null then','if me is null or public.membership_status() not in (''admin'',''approved'') then','i');
end $$;
commit;
