-- The drill letter's details, on the drill itself: what to wear, what to bring, and the
-- schedule. Report time and place were already there (start_time, location).
alter table drill_events
  add column uniform text,
  add column bring_items text,
  add column schedule text;

-- A reminder the evening before each drill, on top of the 7-day one at 13:00 UTC.
-- 23:00 UTC is 6 PM Eastern in winter, 7 PM in summer. Same function and vault secret
-- as the 7-day job; {"days": 1} makes it look one day ahead.
select cron.schedule(
  'nightly-drill-reminders',
  '0 23 * * *',
  $job$
    select net.http_post(
      url := 'https://vwprumxbqqjjzsshefwx.supabase.co/functions/v1/send-drill-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'drill_reminder_secret')
      ),
      body := '{"days": 1}'::jsonb,
      timeout_milliseconds := 30000
    );
  $job$
);
