-- Cancelling keeps an event and its attendance/SUTA records, unlike deleting.
-- Null means the event is on.
alter table drill_events
  add column cancelled_at timestamptz;

-- No self check-in for a cancelled event.
drop policy "attendance_self_checkin" on attendance;

create policy "attendance_self_checkin" on attendance
  for insert with check (
    soldier_id in (select id from soldiers where profile_id = auth.uid())
    and drill_event_id in (
      select id from drill_events
      where current_date between event_date and end_date
        and cancelled_at is null
    )
    and status in ('present', 'late')
    and confirmed_by is null
  );
