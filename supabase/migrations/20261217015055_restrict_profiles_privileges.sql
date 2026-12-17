-- Supabase default privileges can already give anon and authenticated full
-- access to new tables in public, which made the narrow grants in
-- create_profiles ineffective. Reset them, then grant only what is needed:
-- signed-in users read their row and edit display_name. Nothing else.
revoke all on table public.profiles from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
