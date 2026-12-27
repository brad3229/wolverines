-- notify_admins_of_request() skipped any request that looked like one from the same Soldier
-- in the last 5 minutes. That was only meant for profile edits.
create or replace function notify_admins_of_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := case when tg_op = 'INSERT' then 'New ' || tg_argv[0] else tg_argv[0] || ' resubmitted' end;
  v_name text;
begin
  select s.rank::text || ' ' || s.last_name into v_name from public.soldiers s where s.id = new.soldier_id;

  insert into public.notifications (profile_id, title, body, link)
  select p.id, v_title, coalesce(v_name, 'A Soldier'), tg_argv[1]
  from public.profiles p
  where p.role = 'admin'
    and p.id is distinct from auth.uid()
    -- One profile edit can save several rows (name, address), and is one alert.
    -- Every other request is its own alert, however close together they come.
    and not (tg_table_name = 'edit_requests' and exists (
      select 1 from public.notifications n
      where n.profile_id = p.id
        and not n.read
        and n.title = v_title
        and n.body = coalesce(v_name, 'A Soldier')
        and n.created_at > now() - interval '5 minutes'
    ));
  return null;
exception when others then
  raise warning 'notify_admins_of_request: %', sqlerrm;
  return null;
end;
$$;
