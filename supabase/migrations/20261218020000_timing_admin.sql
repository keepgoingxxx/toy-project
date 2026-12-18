-- 관리자 지정은 DB 소유자가 검증된 auth.users.id로만 수행한다.
create table public.timing_admins (
  manage_users boolean not null default false,
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.timing_admins enable row level security;
revoke all on public.timing_admins from public, anon, authenticated;
grant select on public.timing_admins to authenticated;
create policy timing_admin_self on public.timing_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- 영상별 시각만 공개한다. 자막 본문, 키, 관리자 ID는 저장하지 않는다.
create table public.timing_overrides (
  video_id text primary key check (video_id ~ '^[a-zA-Z0-9_-]{11}$'),
  revision uuid not null default gen_random_uuid(),
  patches jsonb not null check (jsonb_typeof(patches) = 'array' and jsonb_array_length(patches) <= 2000)
);
alter table public.timing_overrides enable row level security;
revoke all on public.timing_overrides from public, anon, authenticated;
grant select on public.timing_overrides to anon, authenticated;
grant insert (video_id, patches), update (revision, patches) on public.timing_overrides to authenticated;
create policy timing_read on public.timing_overrides for select to anon, authenticated using (true);
create policy timing_add on public.timing_overrides for insert to authenticated
  with check (exists (select 1 from public.timing_admins where user_id = (select auth.uid())));
create policy timing_change on public.timing_overrides for update to authenticated
  using (exists (select 1 from public.timing_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.timing_admins where user_id = (select auth.uid())));

create table public.analysis_blocks (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.analysis_blocks enable row level security;
revoke all on public.analysis_blocks from public, anon, authenticated;
grant select on public.analysis_blocks to authenticated;
create policy analysis_block_self on public.analysis_blocks for select to authenticated
  using (user_id = (select auth.uid()));

create function public.admin_users(search_text text, page_index int)
returns table (id uuid, email text, joined timestamptz, last_login timestamptz, admin boolean, blocked boolean)
language plpgsql security definer stable set search_path = '' as $$
begin
  if not exists(select 1 from public.timing_admins where user_id = auth.uid() and manage_users) then
    raise insufficient_privilege;
  end if;
  return query select u.id, u.email::text, u.created_at, u.last_sign_in_at,
    a.user_id is not null, b.user_id is not null
    from auth.users u left join public.timing_admins a on a.user_id=u.id
    left join public.analysis_blocks b on b.user_id=u.id
    where u.deleted_at is null and (strpos(lower(coalesce(u.email,'')),lower(left(search_text,128))) > 0 or u.id::text = search_text)
    order by u.created_at desc,u.id limit 26 offset greatest(0,least(page_index,100000))*25;
end;
$$;

create function public.admin_set_analysis_block(target uuid, blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.timing_admins where user_id = auth.uid() and manage_users)
    or exists(select 1 from public.timing_admins where user_id=target)
    or blocked is null or not exists(select 1 from auth.users where id=target and deleted_at is null) then
    raise insufficient_privilege;
  end if;
  if blocked then
    insert into public.analysis_blocks(user_id) values(target) on conflict do nothing;
  else
    delete from public.analysis_blocks where user_id=target;
  end if;
end;
$$;
revoke execute on function public.admin_users(text,int), public.admin_set_analysis_block(uuid,boolean) from public, anon;
grant execute on function public.admin_users(text,int), public.admin_set_analysis_block(uuid,boolean) to authenticated;

create policy prevent_blocked_video on public.user_videos as restrictive for insert to authenticated
  with check (not exists(select 1 from public.analysis_blocks where user_id=(select auth.uid())));
