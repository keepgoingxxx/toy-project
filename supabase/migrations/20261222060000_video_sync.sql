-- Published timing overlays. Original captions and learner history are never rewritten.
begin;
create table public.video_sync (
  video_id text primary key check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  revision integer not null default 1,
  active jsonb not null,
  previous jsonb,
  changed_at timestamptz not null default now()
);
alter table public.video_sync enable row level security;
revoke all on public.video_sync from public, anon, authenticated;

create function public.read_video_sync(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('revision',revision,'active',active,'undo',previous is not null)
  from public.video_sync where video_id=p_id
    and (select public.membership_status()) in ('admin','approved')
$$;

create function public.publish_video_sync(p_id text, p_revision integer, p_changes jsonb, p_restore boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if public.membership_status() is distinct from 'admin' then raise insufficient_privilege; end if;
  if p_restore then
    update public.video_sync set active=previous,previous=null,revision=revision+1,changed_at=now()
      where video_id=p_id and revision=p_revision and previous is not null;
  else
    if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 1500
      or octet_length(p_changes::text)>700000 then raise invalid_parameter_value; end if;
    if p_revision=0 then
      insert into public.video_sync(video_id,active,previous) values(p_id,p_changes,'[]'::jsonb)
        on conflict do nothing;
    else
      update public.video_sync set previous=active,active=p_changes,revision=revision+1,changed_at=now()
        where video_id=p_id and revision=p_revision;
    end if;
  end if;
  return found;
end $$;
revoke all on function public.read_video_sync(text),public.publish_video_sync(text,integer,jsonb,boolean) from public,anon;
grant execute on function public.read_video_sync(text),public.publish_video_sync(text,integer,jsonb,boolean) to authenticated;
commit;
