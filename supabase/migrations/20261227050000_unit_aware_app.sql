-- Multi-unit stage 4: the database side of a unit-aware app. The app now works in one
-- unit at a time, passes unit_id itself, and treats admin as admin of that unit.

-- Shown in the nav and on forms; this matches how the unit writes its name.
update units set name = 'A Co 1-120 IN' where name = 'A Co, 1-120 IN';

-- The units the caller works in: on the current roster, or an admin. A super-admin
-- sees only these too; to work in another unit they become its admin.
create function my_units()
returns table (id uuid, name text, is_admin boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.name, exists (
    select 1 from public.unit_admins ua where ua.unit_id = u.id and ua.profile_id = auth.uid()
  )
  from public.units u
  where exists (select 1 from public.unit_admins ua where ua.unit_id = u.id and ua.profile_id = auth.uid())
     or exists (
       select 1
       from public.unit_soldiers us
       join public.soldiers s on s.id = us.soldier_id
       where us.unit_id = u.id and us.left_at is null and s.profile_id = auth.uid()
     )
  order by u.name;
$$;

-- Puts a soldier the caller just added onto their unit's roster. Only for a soldier
-- they created that is on no roster yet, so it can't pull in someone from another unit.
-- Already on this unit's roster (from sync_single_unit_soldier()) counts as done.
create function place_new_soldier(p_soldier_id uuid, p_unit_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_unit_admin(p_unit_id) then
    raise exception 'Only this unit''s admins can add to its roster.' using errcode = '42501';
  end if;
  if public.soldier_in_unit(p_soldier_id, p_unit_id) then
    return;
  end if;
  if not exists (select 1 from public.soldiers where id = p_soldier_id and created_by = auth.uid())
     or not public.soldier_unplaced(p_soldier_id) then
    raise exception 'That Soldier can''t be added here.' using errcode = '42501';
  end if;
  insert into public.unit_soldiers (unit_id, soldier_id) values (p_unit_id, p_soldier_id);
end;
$$;

revoke execute on function my_units(), place_new_soldier(uuid, uuid) from public, anon;
grant execute on function my_units(), place_new_soldier(uuid, uuid) to authenticated;

-- If placing a new soldier fails, the app deletes it rather than leave it on no roster.
drop policy "soldiers_admin_delete" on soldiers;
create policy "soldiers_admin_delete" on soldiers
  for delete using (
    can_delete_soldier(id)
    or (created_by = auth.uid() and is_admin() and soldier_unplaced(id))
  );

-- Admin is now granted per unit (set-user-role writes unit_admins). profiles.role
-- follows it, because sign-in still requires a second factor of anyone who is an
-- admin anywhere.
drop trigger profiles_sync_single_unit on profiles;
drop function sync_single_unit_admin();

create function sync_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid := coalesce(new.profile_id, old.profile_id);
begin
  update public.profiles
  set role = case
    when exists (select 1 from public.unit_admins where profile_id = v_profile_id) then 'admin'::public.user_role
    else 'soldier'::public.user_role
  end
  where id = v_profile_id;
  return null;
end;
$$;

revoke execute on function sync_profile_role() from public, anon, authenticated;

create trigger unit_admins_sync_profile_role
  after insert or delete on unit_admins
  for each row execute function sync_profile_role();

-- Months are per unit; the app now upserts on (unit_id, month).
alter table readiness_snapshots drop constraint readiness_snapshots_month_key;

-- Kept on purpose: the sole_unit_id() defaults and sync_single_unit_soldier(). The app
-- no longer relies on them, but copies of ATLAS still open from before this change do,
-- and both stop doing anything once a second unit exists.
