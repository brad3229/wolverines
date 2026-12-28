-- Multi-unit stage 5: moving people between units, and the super-admin's unit tools.
--
-- A transfer starts with the Soldier: they get a one-time code and give it to their new
-- unit's admin, who enters it. No admin ever searches other units for people, and the
-- Soldier's personal info reaches the new unit only because they handed over the code.
-- Entering it moves them: their old rosters end, along with any admin rights there, and
-- their platoon/squad/team are cleared. The old units keep their records, and see the
-- Soldier's name and rank on them, nothing more.

-- At most one live code per Soldier. Only the hash is stored. No policies: reached only
-- through the functions below.
create table transfer_codes (
  soldier_id uuid primary key references soldiers (id) on delete cascade,
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

alter table transfer_codes enable row level security;
revoke all on transfer_codes from anon, authenticated;

create function transfer_code_hash(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  -- Ignores dashes, spaces and case, as people type codes.
  select encode(extensions.digest(upper(regexp_replace(p_code, '[^0-9A-Fa-f]', '', 'g')), 'sha256'), 'hex');
$$;

-- For the signed-in Soldier. Replaces any earlier code. 48 random bits, as XXXX-XXXX-XXXX.
create function create_transfer_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_soldier_id uuid;
  v_code text := upper(encode(extensions.gen_random_bytes(6), 'hex'));
begin
  select id into v_soldier_id from public.soldiers where profile_id = auth.uid();
  if v_soldier_id is null then
    raise exception 'Your account has no Soldier record.' using errcode = '42501';
  end if;
  insert into public.transfer_codes (soldier_id, code_hash)
  values (v_soldier_id, public.transfer_code_hash(v_code))
  on conflict (soldier_id) do update
    set code_hash = excluded.code_hash, created_at = now(), expires_at = now() + interval '7 days';
  return substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4);
end;
$$;

-- For an admin of the receiving unit. Returns the Soldier's id.
create function redeem_transfer_code(p_code text, p_unit_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_soldier public.soldiers%rowtype;
  v_unit_name text;
  v_old_units uuid[];
begin
  if not public.is_unit_admin(p_unit_id) then
    raise exception 'Only this unit''s admins can add to its roster.' using errcode = '42501';
  end if;

  select s.* into v_soldier
  from public.transfer_codes tc
  join public.soldiers s on s.id = tc.soldier_id
  where tc.code_hash = public.transfer_code_hash(p_code) and tc.expires_at > now();
  if v_soldier.id is null then
    raise exception 'That code is wrong or has expired. Ask the Soldier for a new one.' using errcode = 'P0002';
  end if;
  if public.soldier_in_unit(v_soldier.id, p_unit_id) then
    raise exception 'That Soldier is already in your unit.' using errcode = '23505';
  end if;

  select name into v_unit_name from public.units where id = p_unit_id;
  select coalesce(array_agg(unit_id), '{}') into v_old_units
  from public.unit_soldiers where soldier_id = v_soldier.id and left_at is null;

  update public.unit_soldiers set left_at = now() where soldier_id = v_soldier.id and left_at is null;
  if v_soldier.profile_id is not null then
    delete from public.unit_admins where profile_id = v_soldier.profile_id and unit_id = any (v_old_units);
  end if;
  update public.soldiers set platoon = null, squad = null, team = null where id = v_soldier.id;
  insert into public.unit_soldiers (unit_id, soldier_id) values (p_unit_id, v_soldier.id);
  delete from public.transfer_codes where soldier_id = v_soldier.id;

  insert into public.notifications (profile_id, title, body, link)
  select ua.profile_id, 'Soldier transferred out',
         v_soldier.rank || ' ' || v_soldier.last_name || ' moved to ' || v_unit_name, '/admin/roster'
  from public.unit_admins ua
  where ua.unit_id = any (v_old_units) and ua.profile_id is distinct from auth.uid();
  if v_soldier.profile_id is not null then
    insert into public.notifications (profile_id, title, body, link)
    values (v_soldier.profile_id, 'You joined ' || v_unit_name, 'Your records moved with you.', '/soldier/dashboard');
  end if;

  return v_soldier.id;
end;
$$;

-- Takes a Soldier off this unit's roster (ETS, discharge, or a move outside ATLAS). The
-- unit keeps its records; its admins stop seeing the Soldier's personal info.
create function remove_from_unit(p_soldier_id uuid, p_unit_id uuid)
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
  delete from public.transfer_codes where soldier_id = p_soldier_id
    and not exists (select 1 from public.unit_soldiers where soldier_id = p_soldier_id and left_at is null);
end;
$$;

-- Name and rank of people who have left this unit, for labeling its older records.
create function former_unit_soldiers(p_unit_id uuid)
returns table (id uuid, rank text, first_name text, last_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.rank, s.first_name, s.last_name
  from public.soldiers s
  where public.is_unit_admin(p_unit_id)
    and exists (select 1 from public.unit_soldiers us where us.soldier_id = s.id and us.unit_id = p_unit_id)
    and not public.soldier_in_unit(s.id, p_unit_id);
$$;

-- Every unit, with head counts, for the super-admin's Units page. No one's details.
create function units_overview()
returns table (id uuid, name text, roster_count bigint, admin_count bigint, i_am_admin boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    u.id,
    u.name,
    (select count(*) from public.unit_soldiers us where us.unit_id = u.id and us.left_at is null),
    (select count(*) from public.unit_admins ua where ua.unit_id = u.id),
    exists (select 1 from public.unit_admins ua where ua.unit_id = u.id and ua.profile_id = auth.uid())
  from public.units u
  where public.is_super_admin()
  order by u.name;
$$;

revoke execute on function transfer_code_hash(text), create_transfer_code(), redeem_transfer_code(text, uuid),
  remove_from_unit(uuid, uuid), former_unit_soldiers(uuid), units_overview() from public, anon;
revoke execute on function transfer_code_hash(text) from authenticated;
grant execute on function create_transfer_code(), redeem_transfer_code(text, uuid), remove_from_unit(uuid, uuid),
  former_unit_soldiers(uuid), units_overview() to authenticated;
