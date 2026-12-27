-- Multi-unit stage 3: wall units off from each other. Every policy that used the global
-- is_admin() now asks whether the caller administers the record's unit, or, for records
-- that follow the person (soldiers, AFT, weapons quals, avatars), whether the person is
-- currently on a roster the caller administers. Once a soldier leaves a unit, its admins
-- lose sight of their personal info; the unit's own records stay with the unit.
--
-- Soldiers keep seeing their own records from any unit, past or present, but can only
-- add new ones to a unit they are currently on the roster of.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Now "admin of at least one unit". Edge functions use it as a first gate before their
-- own per-target check; no policy uses it to decide whose data someone sees.
create or replace function is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.unit_admins where profile_id = auth.uid())
    and public.has_admin_mfa();
$$;

-- On the roster of this unit right now.
create function soldier_in_unit(p_soldier_id uuid, p_unit_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.unit_soldiers
    where soldier_id = p_soldier_id and unit_id = p_unit_id and left_at is null
  );
$$;

-- On the roster of this unit at any time, so a unit can keep working on the records of
-- someone who has since left.
create function soldier_was_in_unit(p_soldier_id uuid, p_unit_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.unit_soldiers where soldier_id = p_soldier_id and unit_id = p_unit_id
  );
$$;

-- The caller administers a unit this soldier is currently on.
create function can_admin_soldier(p_soldier_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_admin_mfa() and exists (
    select 1
    from public.unit_soldiers us
    join public.unit_admins ua on ua.unit_id = us.unit_id
    where us.soldier_id = p_soldier_id and us.left_at is null and ua.profile_id = auth.uid()
  );
$$;

-- Deleting a soldier deletes their history in every unit, so only when every unit they
-- were ever in is one the caller administers.
create function can_delete_soldier(p_soldier_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_admin_soldier(p_soldier_id) and not exists (
    select 1 from public.unit_soldiers us
    where us.soldier_id = p_soldier_id
      and not exists (
        select 1 from public.unit_admins ua where ua.unit_id = us.unit_id and ua.profile_id = auth.uid()
      )
  );
$$;

-- The account belongs to a soldier the caller administers, or to a fellow admin of one
-- of the caller's units.
create function can_admin_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_admin_mfa() and (
    exists (
      select 1
      from public.soldiers s
      join public.unit_soldiers us on us.soldier_id = s.id and us.left_at is null
      join public.unit_admins ua on ua.unit_id = us.unit_id
      where s.profile_id = p_profile_id and ua.profile_id = auth.uid()
    )
    or exists (
      select 1
      from public.unit_admins target
      join public.unit_admins me on me.unit_id = target.unit_id
      where target.profile_id = p_profile_id and me.profile_id = auth.uid()
    )
  );
$$;

-- Avatars are stored under the owner's account id; anything else in the path is no one's.
create function can_admin_avatar(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner text := (storage.foldername(p_name))[1];
begin
  if v_owner !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.can_admin_profile(v_owner::uuid);
end;
$$;

revoke execute on function soldier_in_unit(uuid, uuid), soldier_was_in_unit(uuid, uuid), can_admin_soldier(uuid),
  can_delete_soldier(uuid), can_admin_profile(uuid), can_admin_avatar(text) from public, anon;
grant execute on function soldier_in_unit(uuid, uuid), soldier_was_in_unit(uuid, uuid), can_admin_soldier(uuid),
  can_delete_soldier(uuid), can_admin_profile(uuid), can_admin_avatar(text) to authenticated;

-- A record never changes unit. Without this, a Soldier resubmitting a request could
-- move it into another unit's queue.
create function prevent_unit_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.unit_id is distinct from old.unit_id then
    raise exception 'A record can''t be moved to another unit.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger drill_events_keep_unit before update of unit_id on drill_events for each row execute function prevent_unit_change();
create trigger task_lists_keep_unit before update of unit_id on task_lists for each row execute function prevent_unit_change();
create trigger counselings_keep_unit before update of unit_id on counselings for each row execute function prevent_unit_change();
create trigger pay_issues_keep_unit before update of unit_id on pay_issues for each row execute function prevent_unit_change();
create trigger gear_requests_keep_unit before update of unit_id on gear_requests for each row execute function prevent_unit_change();
create trigger edit_requests_keep_unit before update of unit_id on edit_requests for each row execute function prevent_unit_change();
create trigger readiness_snapshots_keep_unit before update of unit_id on readiness_snapshots for each row execute function prevent_unit_change();
create trigger attendance_keep_unit before update of unit_id on attendance for each row execute function prevent_unit_change();
create trigger suta_requests_keep_unit before update of unit_id on suta_requests for each row execute function prevent_unit_change();
create trigger task_items_keep_unit before update of unit_id on task_items for each row execute function prevent_unit_change();
create trigger task_list_assignments_keep_unit before update of unit_id on task_list_assignments for each row execute function prevent_unit_change();
create trigger soldier_task_completions_keep_unit before update of unit_id on soldier_task_completions for each row execute function prevent_unit_change();

-- ---------------------------------------------------------------------------
-- Records that follow the person
-- ---------------------------------------------------------------------------

-- The app reads a new soldier back in the same statement that adds it, before the
-- roster trigger has run, so its creator needs to see it while it's on no roster.
alter table soldiers add column created_by uuid default auth.uid() references profiles (id) on delete set null;

-- On no roster, past or present. Checked regardless of which rosters the caller can see.
create function soldier_unplaced(p_soldier_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.unit_soldiers where soldier_id = p_soldier_id);
$$;

revoke execute on function soldier_unplaced(uuid) from public, anon;
grant execute on function soldier_unplaced(uuid) to authenticated;

drop policy "soldiers_admin_all" on soldiers;
-- Inserting needs only some unit's admin: a new row is on no roster, and joins one
-- through sync_single_unit_soldier() for now.
create policy "soldiers_admin_insert" on soldiers
  for insert with check (is_admin());
create policy "soldiers_admin_select" on soldiers
  for select using (
    can_admin_soldier(id)
    or (created_by = auth.uid() and is_admin() and soldier_unplaced(id))
  );
create policy "soldiers_admin_update" on soldiers
  for update using (can_admin_soldier(id)) with check (can_admin_soldier(id));
create policy "soldiers_admin_delete" on soldiers
  for delete using (can_delete_soldier(id));

drop policy "aft_tests_admin_all" on aft_tests;
create policy "aft_tests_admin_all" on aft_tests
  for all using (can_admin_soldier(soldier_id)) with check (can_admin_soldier(soldier_id));

drop policy "weapons_qualifications_admin_all" on weapons_qualifications;
create policy "weapons_qualifications_admin_all" on weapons_qualifications
  for all using (can_admin_soldier(soldier_id)) with check (can_admin_soldier(soldier_id));

drop policy "profiles_select_own_or_admin" on profiles;
create policy "profiles_select_own_or_admin" on profiles
  for select using (id = auth.uid() or can_admin_profile(id));

-- Admins only ever send notifications; reading one is for its owner alone.
drop policy "notifications_admin_all" on notifications;
create policy "notifications_admin_insert" on notifications
  for insert with check (can_admin_profile(profile_id));

drop policy "avatars_admin_all" on storage.objects;
create policy "avatars_admin_all" on storage.objects
  for all using (bucket_id = 'avatars' and can_admin_avatar(name))
  with check (bucket_id = 'avatars' and can_admin_avatar(name));

-- ---------------------------------------------------------------------------
-- Unit records: admin access
-- ---------------------------------------------------------------------------

drop policy "drill_events_admin_all" on drill_events;
create policy "drill_events_admin_all" on drill_events
  for all using (is_unit_admin(unit_id)) with check (is_unit_admin(unit_id));

drop policy "task_lists_admin_all" on task_lists;
create policy "task_lists_admin_all" on task_lists
  for all using (is_unit_admin(unit_id)) with check (is_unit_admin(unit_id));

drop policy "task_items_admin_all" on task_items;
create policy "task_items_admin_all" on task_items
  for all using (is_unit_admin(unit_id)) with check (is_unit_admin(unit_id));

drop policy "readiness_snapshots_admin_all" on readiness_snapshots;
create policy "readiness_snapshots_admin_all" on readiness_snapshots
  for all using (is_unit_admin(unit_id)) with check (is_unit_admin(unit_id));

-- Records about a soldier must be about someone who is or was on the unit's roster.
drop policy "attendance_admin_all" on attendance;
create policy "attendance_admin_all" on attendance
  for all using (is_unit_admin(unit_id))
  with check (is_unit_admin(unit_id) and soldier_was_in_unit(soldier_id, unit_id));

drop policy "counselings_admin_all" on counselings;
create policy "counselings_admin_all" on counselings
  for all using (is_unit_admin(unit_id))
  with check (is_unit_admin(unit_id) and soldier_was_in_unit(soldier_id, unit_id));

drop policy "pay_issues_admin_all" on pay_issues;
create policy "pay_issues_admin_all" on pay_issues
  for all using (is_unit_admin(unit_id))
  with check (is_unit_admin(unit_id) and soldier_was_in_unit(soldier_id, unit_id));

drop policy "gear_requests_admin_all" on gear_requests;
create policy "gear_requests_admin_all" on gear_requests
  for all using (is_unit_admin(unit_id))
  with check (is_unit_admin(unit_id) and soldier_was_in_unit(soldier_id, unit_id));

drop policy "edit_requests_admin_all" on edit_requests;
create policy "edit_requests_admin_all" on edit_requests
  for all using (is_unit_admin(unit_id))
  with check (is_unit_admin(unit_id) and soldier_was_in_unit(soldier_id, unit_id));

drop policy "suta_requests_admin_all" on suta_requests;
create policy "suta_requests_admin_all" on suta_requests
  for all using (is_unit_admin(unit_id))
  with check (is_unit_admin(unit_id) and soldier_was_in_unit(soldier_id, unit_id));

drop policy "task_list_assignments_admin_all" on task_list_assignments;
create policy "task_list_assignments_admin_all" on task_list_assignments
  for all using (is_unit_admin(unit_id))
  with check (is_unit_admin(unit_id) and soldier_was_in_unit(soldier_id, unit_id));

drop policy "soldier_task_completions_admin_all" on soldier_task_completions;
create policy "soldier_task_completions_admin_all" on soldier_task_completions
  for all using (is_unit_admin(unit_id))
  with check (is_unit_admin(unit_id) and soldier_was_in_unit(soldier_id, unit_id));

-- ---------------------------------------------------------------------------
-- Unit records: what members see and submit
-- ---------------------------------------------------------------------------

drop policy "drill_events_select_all" on drill_events;
create policy "drill_events_select_member" on drill_events
  for select using (is_unit_member(unit_id));

drop policy "task_lists_select_all" on task_lists;
create policy "task_lists_select_member" on task_lists
  for select using (is_unit_member(unit_id));

drop policy "task_items_select_all" on task_items;
create policy "task_items_select_member" on task_items
  for select using (is_unit_member(unit_id));

drop policy "attendance_self_checkin" on attendance;
create policy "attendance_self_checkin" on attendance
  for insert with check (
    soldier_id in (select id from soldiers where profile_id = auth.uid())
    and soldier_in_unit(soldier_id, unit_id)
    and drill_event_id in (
      select id from drill_events
      where current_date between event_date and end_date
        and cancelled_at is null
    )
    and status in ('present', 'late')
    and confirmed_by is null
  );

drop policy "edit_requests_insert_own" on edit_requests;
create policy "edit_requests_insert_own" on edit_requests
  for insert with check (
    soldier_id in (select id from soldiers where profile_id = auth.uid())
    and soldier_in_unit(soldier_id, unit_id)
  );

drop policy "gear_requests_insert_own" on gear_requests;
create policy "gear_requests_insert_own" on gear_requests
  for insert with check (
    soldier_id in (select id from soldiers where profile_id = auth.uid())
    and soldier_in_unit(soldier_id, unit_id)
  );

drop policy "pay_issues_insert_own" on pay_issues;
create policy "pay_issues_insert_own" on pay_issues
  for insert with check (
    soldier_id in (select id from soldiers where profile_id = auth.uid())
    and soldier_in_unit(soldier_id, unit_id)
  );

drop policy "suta_requests_insert_own" on suta_requests;
create policy "suta_requests_insert_own" on suta_requests
  for insert with check (
    soldier_id in (select id from soldiers where profile_id = auth.uid())
    and soldier_in_unit(soldier_id, unit_id)
  );

drop policy "soldier_task_completions_insert_own" on soldier_task_completions;
create policy "soldier_task_completions_insert_own" on soldier_task_completions
  for insert with check (
    soldier_id in (select id from soldiers where profile_id = auth.uid())
    and soldier_in_unit(soldier_id, unit_id)
    and status in ('incomplete', 'self_reported')
    and verified_by is null
    and verified_at is null
  );

-- ---------------------------------------------------------------------------
-- Functions that reached across units
-- ---------------------------------------------------------------------------

-- Matched platoons by name alone, so "1st Platoon" would list both units' 1st Platoon.
create or replace function platoonmates_directory()
returns table (
  id uuid,
  first_name text,
  last_name text,
  rank text,
  phone_number text,
  avatar_url text,
  same_squad boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select
    s.id, s.first_name, s.last_name, s.rank, s.phone_number, s.avatar_url,
    coalesce(s.squad is not null and s.squad = my.squad, false) as same_squad
  from public.soldiers my
  join public.soldiers s on s.platoon = my.platoon
  where my.profile_id = auth.uid()
    and s.status = 'active'
    and s.platoon is not null
    and exists (
      select 1
      from public.unit_soldiers mine
      join public.unit_soldiers theirs on theirs.unit_id = mine.unit_id
      where mine.soldier_id = my.id and mine.left_at is null
        and theirs.soldier_id = s.id and theirs.left_at is null
    )
  order by same_squad desc, s.last_name, s.first_name;
$$;

-- Alerted every admin in ATLAS; now only the admins of the request's unit.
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
  select ua.profile_id, v_title, coalesce(v_name, 'A Soldier'), tg_argv[1]
  from public.unit_admins ua
  where ua.unit_id = new.unit_id
    and ua.profile_id is distinct from auth.uid()
    -- One profile edit can save several rows (name, address), and is one alert.
    -- Every other request is its own alert, however close together they come.
    and not (tg_table_name = 'edit_requests' and exists (
      select 1 from public.notifications n
      where n.profile_id = ua.profile_id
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

-- Admin of any unit could edit any counseling's content; now only the counseling's unit.
create or replace function restrict_counseling_acknowledgment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ack_fields text[] := array['acknowledgment', 'individual_remarks', 'signature_name', 'acknowledged_at'];
begin
  -- No signed-in user means the service role or the SQL editor.
  if auth.uid() is not null and not public.is_unit_admin(old.unit_id)
     and (to_jsonb(new) - v_ack_fields) is distinct from (to_jsonb(old) - v_ack_fields) then
    raise exception 'Only the acknowledgment can be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;
