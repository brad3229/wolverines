-- Transfers are now admin to admin: the losing unit sends a Soldier to another unit, and
-- that unit's admins accept or decline. The Soldier does nothing, so a Soldier who
-- won't cooperate can't hold it up. This replaces the Soldier-made transfer codes.
--
-- Until the gaining unit accepts, it sees only the Soldier's rank and name and where
-- they're coming from. Accepting moves them, as before: off the losing unit's roster
-- (and its admin list), platoon/squad/team cleared, onto the gaining unit's roster.

drop function redeem_transfer_code(text, uuid);
drop function create_transfer_code();
drop function transfer_code_hash(text);
drop table transfer_codes;

create type unit_transfer_status as enum ('pending', 'accepted', 'declined', 'cancelled');

create table unit_transfers (
  id uuid primary key default gen_random_uuid(),
  soldier_id uuid not null references soldiers (id) on delete cascade,
  from_unit_id uuid not null references units (id) on delete cascade,
  to_unit_id uuid not null references units (id) on delete cascade,
  status unit_transfer_status not null default 'pending',
  requested_by uuid references profiles (id) on delete set null,
  requested_at timestamptz not null default now(),
  decided_by uuid references profiles (id) on delete set null,
  decided_at timestamptz,
  check (from_unit_id <> to_unit_id)
);

-- One transfer in flight per Soldier.
create unique index unit_transfers_one_pending on unit_transfers (soldier_id) where status = 'pending';

-- No policies: reached only through the functions below.
alter table unit_transfers enable row level security;
revoke all on unit_transfers from anon, authenticated;

-- Every unit's name, so an admin can pick where a Soldier is going. Names only.
create function units_directory()
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.name from public.units u where public.is_admin() order by u.name;
$$;

create function request_transfer(p_soldier_id uuid, p_from_unit_id uuid, p_to_unit_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_soldier public.soldiers%rowtype;
  v_from_name text;
begin
  if not public.is_unit_admin(p_from_unit_id) then
    raise exception 'Only this unit''s admins can transfer its Soldiers.' using errcode = '42501';
  end if;
  if not public.soldier_in_unit(p_soldier_id, p_from_unit_id) then
    raise exception 'That Soldier isn''t on your roster.' using errcode = 'P0002';
  end if;
  if p_to_unit_id = p_from_unit_id or not exists (select 1 from public.units where id = p_to_unit_id) then
    raise exception 'Pick another unit.' using errcode = '22023';
  end if;
  if exists (select 1 from public.unit_transfers where soldier_id = p_soldier_id and status = 'pending') then
    raise exception 'This Soldier already has a transfer waiting. Cancel it first.' using errcode = '23505';
  end if;

  insert into public.unit_transfers (soldier_id, from_unit_id, to_unit_id, requested_by)
  values (p_soldier_id, p_from_unit_id, p_to_unit_id, auth.uid());

  select * into v_soldier from public.soldiers where id = p_soldier_id;
  select name into v_from_name from public.units where id = p_from_unit_id;
  insert into public.notifications (profile_id, title, body, link)
  select ua.profile_id, 'Soldier transferring in',
         v_soldier.rank || ' ' || v_soldier.last_name || ' from ' || v_from_name || '. Accept or decline on the Roster.',
         '/admin/roster'
  from public.unit_admins ua where ua.unit_id = p_to_unit_id;
end;
$$;

create function cancel_transfer(p_transfer_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.unit_transfers
  set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
  where id = p_transfer_id and status = 'pending' and public.is_unit_admin(from_unit_id);
  if not found then
    raise exception 'That transfer can''t be cancelled. It may already be decided.' using errcode = 'P0002';
  end if;
end;
$$;

-- Transfers waiting on this unit to accept, with only what's needed to decide.
create function incoming_transfers(p_unit_id uuid)
returns table (id uuid, soldier_rank text, soldier_first_name text, soldier_last_name text, from_unit_name text, requested_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, s.rank, s.first_name, s.last_name, u.name, t.requested_at
  from public.unit_transfers t
  join public.soldiers s on s.id = t.soldier_id
  join public.units u on u.id = t.from_unit_id
  where t.to_unit_id = p_unit_id and t.status = 'pending' and public.is_unit_admin(p_unit_id)
  order by t.requested_at;
$$;

-- Transfers this unit has sent that are still waiting.
create function outgoing_transfers(p_unit_id uuid)
returns table (id uuid, soldier_id uuid, to_unit_name text, requested_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.soldier_id, u.name, t.requested_at
  from public.unit_transfers t
  join public.units u on u.id = t.to_unit_id
  where t.from_unit_id = p_unit_id and t.status = 'pending' and public.is_unit_admin(p_unit_id)
  order by t.requested_at;
$$;

create function accept_transfer(p_transfer_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_transfer public.unit_transfers%rowtype;
  v_soldier public.soldiers%rowtype;
  v_to_name text;
begin
  select * into v_transfer from public.unit_transfers where id = p_transfer_id and status = 'pending' for update;
  if v_transfer.id is null or not public.is_unit_admin(v_transfer.to_unit_id) then
    raise exception 'That transfer isn''t waiting on your unit.' using errcode = 'P0002';
  end if;
  if not public.soldier_in_unit(v_transfer.soldier_id, v_transfer.from_unit_id) then
    raise exception 'That Soldier is no longer with the unit that sent them.' using errcode = 'P0002';
  end if;

  select * into v_soldier from public.soldiers where id = v_transfer.soldier_id;
  select name into v_to_name from public.units where id = v_transfer.to_unit_id;

  update public.unit_soldiers set left_at = now()
  where soldier_id = v_soldier.id and unit_id = v_transfer.from_unit_id and left_at is null;
  if v_soldier.profile_id is not null then
    delete from public.unit_admins where profile_id = v_soldier.profile_id and unit_id = v_transfer.from_unit_id;
  end if;
  update public.soldiers set platoon = null, squad = null, team = null where id = v_soldier.id;
  if not public.soldier_in_unit(v_soldier.id, v_transfer.to_unit_id) then
    insert into public.unit_soldiers (unit_id, soldier_id) values (v_transfer.to_unit_id, v_soldier.id);
  end if;
  update public.unit_transfers set status = 'accepted', decided_by = auth.uid(), decided_at = now() where id = v_transfer.id;

  insert into public.notifications (profile_id, title, body, link)
  select ua.profile_id, 'Transfer accepted', v_soldier.rank || ' ' || v_soldier.last_name || ' is now in ' || v_to_name, '/admin/roster'
  from public.unit_admins ua where ua.unit_id = v_transfer.from_unit_id;
  if v_soldier.profile_id is not null then
    insert into public.notifications (profile_id, title, body, link)
    values (v_soldier.profile_id, 'You joined ' || v_to_name, 'Your records moved with you.', '/soldier/dashboard');
  end if;

  return v_soldier.id;
end;
$$;

create function decline_transfer(p_transfer_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_transfer public.unit_transfers%rowtype;
  v_soldier public.soldiers%rowtype;
  v_to_name text;
begin
  select * into v_transfer from public.unit_transfers where id = p_transfer_id and status = 'pending' for update;
  if v_transfer.id is null or not public.is_unit_admin(v_transfer.to_unit_id) then
    raise exception 'That transfer isn''t waiting on your unit.' using errcode = 'P0002';
  end if;
  update public.unit_transfers set status = 'declined', decided_by = auth.uid(), decided_at = now() where id = v_transfer.id;

  select * into v_soldier from public.soldiers where id = v_transfer.soldier_id;
  select name into v_to_name from public.units where id = v_transfer.to_unit_id;
  insert into public.notifications (profile_id, title, body, link)
  select ua.profile_id, 'Transfer declined', v_to_name || ' declined ' || v_soldier.rank || ' ' || v_soldier.last_name, '/admin/roster'
  from public.unit_admins ua where ua.unit_id = v_transfer.from_unit_id;
end;
$$;

-- Removing someone from the unit also calls off any transfer the unit had sent.
create or replace function remove_from_unit(p_soldier_id uuid, p_unit_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
begin
  if not public.is_unit_admin(p_unit_id) then
    raise exception 'Only this unit''s admins can change its roster.' using errcode = '42501';
  end if;
  select profile_id into v_profile_id from public.soldiers where id = p_soldier_id;
  if v_profile_id = auth.uid() then
    raise exception 'You can''t remove yourself from the unit.' using errcode = '42501';
  end if;

  update public.unit_soldiers set left_at = now()
  where soldier_id = p_soldier_id and unit_id = p_unit_id and left_at is null;
  if not found then
    raise exception 'That Soldier isn''t on this unit''s roster.' using errcode = 'P0002';
  end if;
  if v_profile_id is not null then
    delete from public.unit_admins where profile_id = v_profile_id and unit_id = p_unit_id;
  end if;
  if not exists (select 1 from public.unit_soldiers where soldier_id = p_soldier_id and left_at is null) then
    update public.soldiers set platoon = null, squad = null, team = null where id = p_soldier_id;
  end if;
  update public.unit_transfers set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
  where soldier_id = p_soldier_id and from_unit_id = p_unit_id and status = 'pending';
end;
$$;

revoke execute on function units_directory(), request_transfer(uuid, uuid, uuid), cancel_transfer(uuid),
  incoming_transfers(uuid), outgoing_transfers(uuid), accept_transfer(uuid), decline_transfer(uuid) from public, anon;
grant execute on function units_directory(), request_transfer(uuid, uuid, uuid), cancel_transfer(uuid),
  incoming_transfers(uuid), outgoing_transfers(uuid), accept_transfer(uuid), decline_transfer(uuid) to authenticated;
