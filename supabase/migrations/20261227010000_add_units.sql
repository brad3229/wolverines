-- Multi-unit foundation (stage 1). ATLAS was built for one unit: every admin saw every
-- record. This adds units, who belongs to which, and per-unit access checks. Nothing reads
-- them yet: existing policies still use is_admin(), so no one's access changes here.
--
-- Personal info lives on `soldiers` and follows the person between units. A unit's
-- roster is `unit_soldiers`; a transfer ends one row (left_at) and starts another.
-- Unit admin is held per unit in `unit_admins`, keyed by account rather than soldier,
-- because an admin needn't be on any roster.

create table units (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid references profiles (id) on delete set null
);

create table unit_soldiers (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references units (id) on delete restrict,
  soldier_id uuid not null references soldiers (id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  check (left_at is null or left_at >= joined_at)
);

-- One current membership per soldier per unit; past ones stay as history.
create unique index unit_soldiers_current_key on unit_soldiers (unit_id, soldier_id) where left_at is null;
create index unit_soldiers_soldier_id_idx on unit_soldiers (soldier_id);

create table unit_admins (
  unit_id uuid not null references units (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references profiles (id) on delete set null,
  primary key (unit_id, profile_id)
);

create index unit_admins_profile_id_idx on unit_admins (profile_id);

-- Its own table, not a profiles column, so no future profiles policy can ever let
-- someone grant it to themselves. Rows are added by hand in the SQL editor.
create table super_admins (
  profile_id uuid primary key references profiles (id) on delete cascade,
  granted_at timestamptz not null default now()
);

-- The admin second-factor rule from is_admin(): TOTP (aal2) or a passkey sign-in.
create function has_admin_mfa()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.jwt() ->> 'aal') = 'aal2'
    or exists (
      select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) elem
      where elem ->> 'method' = 'passkey'
    );
$$;

-- Manages units and their admins. It deliberately does not read any unit's data:
-- to see a unit, a super-admin makes themselves its admin, which that unit can see.
create function is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.super_admins where profile_id = auth.uid())
    and public.has_admin_mfa();
$$;

create function is_unit_admin(p_unit_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.unit_admins where unit_id = p_unit_id and profile_id = auth.uid()
  )
  and public.has_admin_mfa();
$$;

-- Member-level (Soldier) access: on the unit's current roster, or one of its admins.
-- No second factor, matching what Soldiers get today.
create function is_unit_member(p_unit_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.unit_soldiers us
    join public.soldiers s on s.id = us.soldier_id
    where us.unit_id = p_unit_id and us.left_at is null and s.profile_id = auth.uid()
  )
  or exists (
    select 1 from public.unit_admins where unit_id = p_unit_id and profile_id = auth.uid()
  );
$$;

revoke execute on function has_admin_mfa(), is_super_admin(), is_unit_admin(uuid), is_unit_member(uuid) from public, anon;
grant execute on function has_admin_mfa(), is_super_admin(), is_unit_admin(uuid), is_unit_member(uuid) to authenticated;

alter table units enable row level security;
alter table unit_soldiers enable row level security;
alter table unit_admins enable row level security;
alter table super_admins enable row level security;

create policy "units_select_member" on units
  for select using (is_unit_member(id) or is_super_admin());
create policy "units_super_admin_write" on units
  for all using (is_super_admin()) with check (is_super_admin());

-- Unit admins can't write rosters directly yet: adding any soldier_id to their unit would
-- hand them that person's personal info. Joining goes through invites in a later stage.
create policy "unit_soldiers_select" on unit_soldiers
  for select using (
    is_unit_admin(unit_id)
    or is_super_admin()
    or soldier_id in (select id from soldiers where profile_id = auth.uid())
  );
create policy "unit_soldiers_super_admin_write" on unit_soldiers
  for all using (is_super_admin()) with check (is_super_admin());

create policy "unit_admins_select" on unit_admins
  for select using (profile_id = auth.uid() or is_unit_admin(unit_id) or is_super_admin());
create policy "unit_admins_super_admin_write" on unit_admins
  for all using (is_super_admin()) with check (is_super_admin());

create policy "super_admins_select_own" on super_admins
  for select using (profile_id = auth.uid());

revoke all on units, unit_soldiers, unit_admins, super_admins from anon;
grant select, insert, update, delete on units, unit_soldiers, unit_admins to authenticated;
grant select on super_admins to authenticated;

-- Everything so far belongs to one unit.
with unit as (
  insert into units (name) values ('A Co, 1-120 IN') returning id
),
roster as (
  insert into unit_soldiers (unit_id, soldier_id, joined_at)
  select unit.id, s.id, s.created_at from unit, soldiers s
)
insert into unit_admins (unit_id, profile_id)
select unit.id, p.id from unit, profiles p where p.role = 'admin';

-- Temporary bridge until the app knows about units (stage 4): while there is exactly
-- one unit, keep it in step with how the app adds soldiers and admins today.
create function sync_single_unit_soldier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.units) = 1 then
    insert into public.unit_soldiers (unit_id, soldier_id)
    select id, new.id from public.units;
  end if;
  return new;
end;
$$;

create trigger soldiers_sync_single_unit
  after insert on soldiers
  for each row execute function sync_single_unit_soldier();

create function sync_single_unit_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.units) = 1 then
    if new.role = 'admin' then
      insert into public.unit_admins (unit_id, profile_id)
      select id, new.id from public.units
      on conflict do nothing;
    else
      delete from public.unit_admins where profile_id = new.id;
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_sync_single_unit
  after update of role on profiles
  for each row when (old.role is distinct from new.role)
  execute function sync_single_unit_admin();

revoke execute on function sync_single_unit_soldier(), sync_single_unit_admin() from public, anon, authenticated;
