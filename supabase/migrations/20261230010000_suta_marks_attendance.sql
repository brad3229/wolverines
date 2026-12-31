-- Approving a SUTA request now marks the Soldier Excused for that drill, so cadre don't
-- have to mark it again on drill weekend. "Present at Alternate Location" is left
-- alone: they're still drilling, somewhere else, and cadre mark it. Someone who already
-- checked in (present/late) is never overwritten. If an approval is taken back, the
-- Excused it made is removed, but not one cadre marked by hand.

create function suta_attendance_reason(p_type public.suta_request_type)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'Approved SUTA request: ' || case p_type
    when 'suta_before' then 'SUTA Before'
    when 'suta_after' then 'SUTA After'
    when 'rma' then 'RMA'
    when 'authorized_absence' then 'Authorized Absence'
    else 'SUTA'
  end;
$$;

create function sync_suta_attendance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved'
     and new.request_type is distinct from 'present_at_alt_location' then
    insert into public.attendance (drill_event_id, soldier_id, unit_id, status, reason, marked_by, marked_at, confirmed_by, confirmed_at)
    values (new.drill_event_id, new.soldier_id, new.unit_id, 'excused', public.suta_attendance_reason(new.request_type),
            new.reviewed_by, now(), new.reviewed_by, now())
    on conflict (drill_event_id, soldier_id) do update
      set status = 'excused', reason = excluded.reason, marked_by = excluded.marked_by, marked_at = now(),
          confirmed_by = excluded.confirmed_by, confirmed_at = now()
      where public.attendance.status in ('absent', 'excused');
  elsif old.status = 'approved' and new.status is distinct from 'approved' then
    delete from public.attendance
    where drill_event_id = new.drill_event_id and soldier_id = new.soldier_id
      and status = 'excused' and reason like 'Approved SUTA request:%';
  end if;
  return null;
end;
$$;

revoke execute on function sync_suta_attendance() from public, anon, authenticated;

create trigger suta_marks_attendance after update of status on suta_requests
  for each row execute function sync_suta_attendance();

-- Requests already approved for drills that haven't ended get the same Excused now.
insert into attendance (drill_event_id, soldier_id, unit_id, status, reason, marked_by, marked_at, confirmed_by, confirmed_at)
select r.drill_event_id, r.soldier_id, r.unit_id, 'excused', suta_attendance_reason(r.request_type),
       r.reviewed_by, now(), r.reviewed_by, now()
from suta_requests r
join drill_events e on e.id = r.drill_event_id
where r.status = 'approved'
  and r.request_type is distinct from 'present_at_alt_location'
  and e.end_date >= current_date
  and e.cancelled_at is null
on conflict (drill_event_id, soldier_id) do nothing;
