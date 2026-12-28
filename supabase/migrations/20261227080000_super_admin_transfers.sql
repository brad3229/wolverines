-- Super-admin override for transfers that get stuck: a gaining unit that never answers
-- (or has no admin yet), or a losing unit that won't send someone. The super-admin can
-- complete or cancel any waiting transfer, or move a Soldier found by DoD ID. They see
-- only rank, name and current unit, as the gaining unit does. Every override is kept in
-- unit_transfers, decided by the super-admin.

-- The move itself, shared by a normal accept and the overrides. Not callable directly.
create function move_soldier(p_soldier_id uuid, p_to_unit_id uuid, p_from_unit_ids uuid[], p_by_super_admin boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_soldier public.soldiers%rowtype;
  v_to_name text;
begin
  select * into v_soldier from public.soldiers where id = p_soldier_id;
  select name into v_to_name from public.units where id = p_to_unit_id;

  update public.unit_soldiers set left_at = now()
  where soldier_id = p_soldier_id and unit_id = any (p_from_unit_ids) and left_at is null;
  if v_soldier.profile_id is not null then
    delete from public.unit_admins where profile_id = v_soldier.profile_id and unit_id = any (p_from_unit_ids);
  end if;
  update public.soldiers set platoon = null, squad = null, team = null where id = p_soldier_id;
  if not public.soldier_in_unit(p_soldier_id, p_to_unit_id) then
    insert into public.unit_soldiers (unit_id, soldier_id) values (p_to_unit_id, p_soldier_id);
  end if;

  insert into public.notifications (profile_id, title, body, link)
  select ua.profile_id, 'Transfer complete', v_soldier.rank || ' ' || v_soldier.last_name || ' is now in ' || v_to_name, '/admin/roster'
  from public.unit_admins ua
  where ua.unit_id = any (p_from_unit_ids) and ua.profile_id is distinct from auth.uid();
  -- A normal accept was the gaining unit's own decision; an override needs telling them.
  if p_by_super_admin then
    insert into public.notifications (profile_id, title, body, link)
    select ua.profile_id, 'Soldier added to your roster',
           v_soldier.rank || ' ' || v_soldier.last_name || ' was transferred in by the ATLAS admin.', '/admin/roster'
    from public.unit_admins ua
    where ua.unit_id = p_to_unit_id and ua.profile_id is distinct from auth.uid();
  end if;
  if v_soldier.profile_id is not null then
    insert into public.notifications (profile_id, title, body, link)
    values (v_soldier.profile_id, 'You joined ' || v_to_name, 'Your records moved with you.', '/soldier/dashboard');
  end if;
end;
$$;

revoke execute on function move_soldier(uuid, uuid, uuid[], boolean) from public, anon, authenticated;

create or replace function accept_transfer(p_transfer_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_transfer public.unit_transfers%rowtype;
begin
  select * into v_transfer from public.unit_transfers where id = p_transfer_id and status = 'pending' for update;
  if v_transfer.id is null or not public.is_unit_admin(v_transfer.to_unit_id) then
    raise exception 'That transfer isn''t waiting on your unit.' using errcode = 'P0002';
  end if;
  if not public.soldier_in_unit(v_transfer.soldier_id, v_transfer.from_unit_id) then
    raise exception 'That Soldier is no longer with the unit that sent them.' using errcode = 'P0002';
  end if;

  perform public.move_soldier(v_transfer.soldier_id, v_transfer.to_unit_id, array[v_transfer.from_unit_id], false);
  update public.unit_transfers set status = 'accepted', decided_by = auth.uid(), decided_at = now() where id = v_transfer.id;
  return v_transfer.soldier_id;
end;
$$;

-- Every waiting transfer, for the super-admin.
create function all_pending_transfers()
returns table (
  id uuid, soldier_rank text, soldier_first_name text, soldier_last_name text,
  from_unit_name text, to_unit_name text, to_unit_admin_count bigint, requested_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, s.rank, s.first_name, s.last_name, f.name, tu.name,
         (select count(*) from public.unit_admins ua where ua.unit_id = t.to_unit_id), t.requested_at
  from public.unit_transfers t
  join public.soldiers s on s.id = t.soldier_id
  join public.units f on f.id = t.from_unit_id
  join public.units tu on tu.id = t.to_unit_id
  where t.status = 'pending' and public.is_super_admin()
  order by t.requested_at;
$$;

create function super_complete_transfer(p_transfer_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_transfer public.unit_transfers%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Only the ATLAS admin can do this.' using errcode = '42501';
  end if;
  select * into v_transfer from public.unit_transfers where id = p_transfer_id and status = 'pending' for update;
  if v_transfer.id is null then
    raise exception 'That transfer is no longer waiting.' using errcode = 'P0002';
  end if;
  -- Taken off the losing roster since it was sent: still land them in the gaining unit.
  perform public.move_soldier(v_transfer.soldier_id, v_transfer.to_unit_id, array[v_transfer.from_unit_id], true);
  update public.unit_transfers set status = 'accepted', decided_by = auth.uid(), decided_at = now() where id = v_transfer.id;
end;
$$;

create function super_cancel_transfer(p_transfer_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_transfer public.unit_transfers%rowtype;
  v_soldier public.soldiers%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Only the ATLAS admin can do this.' using errcode = '42501';
  end if;
  update public.unit_transfers set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
  where id = p_transfer_id and status = 'pending'
  returning * into v_transfer;
  if v_transfer.id is null then
    raise exception 'That transfer is no longer waiting.' using errcode = 'P0002';
  end if;
  select * into v_soldier from public.soldiers where id = v_transfer.soldier_id;
  insert into public.notifications (profile_id, title, body, link)
  select ua.profile_id, 'Transfer cancelled',
         'The ATLAS admin cancelled the transfer of ' || v_soldier.rank || ' ' || v_soldier.last_name || '.', '/admin/roster'
  from public.unit_admins ua
  where ua.unit_id in (v_transfer.from_unit_id, v_transfer.to_unit_id) and ua.profile_id is distinct from auth.uid();
end;
$$;

-- Finds one Soldier by DoD ID: rank, name and the units they're on now. Nothing else.
create function super_find_soldier(p_dod_id text)
returns table (id uuid, rank text, first_name text, last_name text, current_units text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.rank, s.first_name, s.last_name,
         (select string_agg(u.name, ', ' order by u.name)
          from public.unit_soldiers us join public.units u on u.id = us.unit_id
          where us.soldier_id = s.id and us.left_at is null)
  from public.soldiers s
  where public.is_super_admin() and s.dod_id = regexp_replace(p_dod_id, '\s', '', 'g');
$$;

-- Moves a Soldier off every roster they're on into this one, without either unit acting.
create function super_move_soldier(p_soldier_id uuid, p_to_unit_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_from uuid[];
begin
  if not public.is_super_admin() then
    raise exception 'Only the ATLAS admin can do this.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.soldiers where id = p_soldier_id)
     or not exists (select 1 from public.units where id = p_to_unit_id) then
    raise exception 'Soldier or unit not found.' using errcode = 'P0002';
  end if;
  if public.soldier_in_unit(p_soldier_id, p_to_unit_id) then
    raise exception 'That Soldier is already in that unit.' using errcode = '23505';
  end if;

  select coalesce(array_agg(unit_id), '{}') into v_from
  from public.unit_soldiers where soldier_id = p_soldier_id and left_at is null;

  update public.unit_transfers set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
  where soldier_id = p_soldier_id and status = 'pending';
  insert into public.unit_transfers (soldier_id, from_unit_id, to_unit_id, status, requested_by, decided_by, decided_at)
  select p_soldier_id, f, p_to_unit_id, 'accepted', auth.uid(), auth.uid(), now() from unnest(v_from) f;

  perform public.move_soldier(p_soldier_id, p_to_unit_id, v_from, true);
end;
$$;

revoke execute on function all_pending_transfers(), super_complete_transfer(uuid), super_cancel_transfer(uuid),
  super_find_soldier(text), super_move_soldier(uuid, uuid) from public, anon;
grant execute on function all_pending_transfers(), super_complete_transfer(uuid), super_cancel_transfer(uuid),
  super_find_soldier(text), super_move_soldier(uuid, uuid) to authenticated;
