-- Tells admins when a Soldier submits or resubmits a request, and sends request-related
-- notifications to people's devices as well as the in-app bell.
--
-- Needs pg_net, the drill_reminder_secret Vault secret and the send-notification edge
-- function. Nothing here may ever stop a request from saving, so failures only warn.

-- No row means the default. Kept per account, not per device, so it survives a new phone.
create table notification_settings (
  profile_id uuid primary key default auth.uid() references profiles (id) on delete cascade,
  request_alerts boolean not null default true
);

alter table notification_settings enable row level security;

create policy "notification_settings_own" on notification_settings
  for all using (profile_id = auth.uid()) with check (profile_id = auth.uid());

grant select, insert, update on notification_settings to authenticated;
grant select on notification_settings to service_role;

-- Trigger arguments: what to call the request, and the admin page that lists it.
create function notify_admins_of_request()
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
    and not exists (
      select 1 from public.notifications n
      where n.profile_id = p.id
        and not n.read
        and n.title = v_title
        and n.body = coalesce(v_name, 'A Soldier')
        and n.created_at > now() - interval '5 minutes'
    );
  return null;
exception when others then
  raise warning 'notify_admins_of_request: %', sqlerrm;
  return null;
end;
$$;

create trigger notify_admins after insert on suta_requests
  for each row execute function notify_admins_of_request('SUTA request', '/admin/suta');
create trigger notify_admins after insert on pay_issues
  for each row execute function notify_admins_of_request('pay issue', '/admin/pay-issues');
create trigger notify_admins after insert on gear_requests
  for each row execute function notify_admins_of_request('gear request', '/admin/gear-requests');
create trigger notify_admins after insert on edit_requests
  for each row execute function notify_admins_of_request('profile change', '/admin/dashboard');

-- Clearing correction_notes is how a sent-back request gets resubmitted.
create trigger notify_admins_resubmitted after update on suta_requests
  for each row when (old.correction_notes is not null and new.correction_notes is null)
  execute function notify_admins_of_request('SUTA request', '/admin/suta');
create trigger notify_admins_resubmitted after update on gear_requests
  for each row when (old.correction_notes is not null and new.correction_notes is null)
  execute function notify_admins_of_request('Gear request', '/admin/gear-requests');

-- Hands the notification to the edge function, which does the actual sending. pg_net only
-- sends once the transaction commits, so the function always finds the row.
create function push_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://vwprumxbqqjjzsshefwx.supabase.co/functions/v1/send-notification',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'drill_reminder_secret')
    ),
    body := jsonb_build_object('notificationId', new.id),
    timeout_milliseconds := 30000
  );
  return null;
exception when others then
  raise warning 'push_notification: %', sqlerrm;
  return null;
end;
$$;

-- Attendance and task notifications stay in-app only: marking a whole formation present
-- would otherwise buzz everyone at once.
create trigger push_notification after insert on notifications
  for each row when (
    new.link in (
      '/admin/suta', '/admin/pay-issues', '/admin/gear-requests', '/admin/dashboard',
      '/soldier/suta', '/soldier/pay-issues', '/soldier/gear-requests', '/soldier/profile'
    )
  )
  execute function push_notification();
