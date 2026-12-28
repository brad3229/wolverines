-- Stops a unit admin making a second record for someone already in ATLAS (for example a
-- Soldier coming from another state, or one removed from their old unit). Before a new
-- Soldier is saved, the DoD ID is checked. If it's already in ATLAS, nothing is created:
-- the super-admin gets a request instead and adds the existing record to the unit, so
-- the Soldier keeps their history and sign-in. The admin learns only that the DoD ID is
-- already in ATLAS, nothing about the person, until the super-admin adds them.

create table soldier_join_requests (
  id uuid primary key default gen_random_uuid(),
  soldier_id uuid not null references soldiers (id) on delete cascade,
  unit_id uuid not null references units (id) on delete cascade,
  -- The name the admin typed, so the super-admin can check it's the same person.
  entered_rank text,
  entered_first_name text,
  entered_last_name text,
  status unit_transfer_status not null default 'pending',
  requested_by uuid references profiles (id) on delete set null,
  requested_at timestamptz not null default now(),
  decided_by uuid references profiles (id) on delete set null,
  decided_at timestamptz
);

create unique index soldier_join_requests_one_pending on soldier_join_requests (soldier_id, unit_id) where status = 'pending';

-- No policies: reached only through the functions below.
alter table soldier_join_requests enable row level security;
revoke all on soldier_join_requests from anon, authenticated;

-- Called before saving a new Soldier. Returns 'new' (go ahead and create them),
-- 'on_roster' (already on this unit's roster) or 'requested' (already in ATLAS; the
-- super-admin was asked to add them).
create function check_new_soldier(p_unit_id uuid, p_dod_id text, p_rank text, p_first_name text, p_last_name text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_dod_id text := regexp_replace(coalesce(p_dod_id, ''), '\s', '', 'g');
  v_soldier_id uuid;
  v_request_id uuid;
  v_unit_name text;
begin
  if not public.is_unit_admin(p_unit_id) then
    raise exception 'Only an admin of this unit can add Soldiers to it.' using errcode = '42501';
  end if;
  if v_dod_id = '' then
    return 'new';
  end if;

  if exists (
    select 1 from public.soldiers s
    where regexp_replace(s.dod_id, '\s', '', 'g') = v_dod_id and public.soldier_in_unit(s.id, p_unit_id)
  ) then
    return 'on_roster';
  end if;

  -- The oldest record with the ID, the one most likely to hold their history.
  select s.id into v_soldier_id from public.soldiers s
  where regexp_replace(s.dod_id, '\s', '', 'g') = v_dod_id
  order by s.created_at
  limit 1;
  if v_soldier_id is null then
    return 'new';
  end if;

  insert into public.soldier_join_requests (soldier_id, unit_id, entered_rank, entered_first_name, entered_last_name, requested_by)
  values (v_soldier_id, p_unit_id, nullif(trim(p_rank), ''), nullif(trim(p_first_name), ''), nullif(trim(p_last_name), ''), auth.uid())
  on conflict (soldier_id, unit_id) where status = 'pending' do nothing
  returning id into v_request_id;

  -- Asked before and still waiting: don't notify again.
  if v_request_id is not null then
    select name into v_unit_name from public.units where id = p_unit_id;
    insert into public.notifications (profile_id, title, body, link)
    select sa.profile_id, 'Soldier already in ATLAS',
           v_unit_name || ' is trying to add ' || coalesce(nullif(trim(p_rank), '') || ' ', '') || coalesce(trim(p_last_name), '')
             || ', who already has an ATLAS record.',
           '/admin/units'
    from public.super_admins sa;
  end if;
  return 'requested';
end;
$$;

-- Waiting requests, for the super-admin: who the unit typed in, and who the DoD ID
-- actually belongs to, so a typo is easy to spot.
create function all_join_requests()
returns table (
  id uuid, unit_name text, entered_rank text, entered_first_name text, entered_last_name text,
  soldier_rank text, soldier_first_name text, soldier_last_name text, current_units text, requested_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, u.name, r.entered_rank, r.entered_first_name, r.entered_last_name,
         s.rank, s.first_name, s.last_name,
         (select string_agg(cu.name, ', ' order by cu.name)
          from public.unit_soldiers us join public.units cu on cu.id = us.unit_id
          where us.soldier_id = s.id and us.left_at is null),
         r.requested_at
  from public.soldier_join_requests r
  join public.units u on u.id = r.unit_id
  join public.soldiers s on s.id = r.soldier_id
  where r.status = 'pending' and public.is_super_admin()
  order by r.requested_at;
$$;

-- Adds the existing record to the unit, moving them off any roster they're on now.
create function accept_join_request(p_request_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_request public.soldier_join_requests%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Only the ATLAS admin can do this.' using errcode = '42501';
  end if;
  select * into v_request from public.soldier_join_requests where id = p_request_id and status = 'pending' for update;
  if v_request.id is null then
    raise exception 'That request is no longer waiting.' using errcode = 'P0002';
  end if;
  if not public.soldier_in_unit(v_request.soldier_id, v_request.unit_id) then
    perform public.super_move_soldier(v_request.soldier_id, v_request.unit_id);
  end if;
  update public.soldier_join_requests set status = 'accepted', decided_by = auth.uid(), decided_at = now()
  where id = v_request.id;
end;
$$;

-- Turns the request down (for example a mistyped DoD ID). Tells the admin who asked,
-- without naming who the DoD ID belongs to.
create function decline_join_request(p_request_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_request public.soldier_join_requests%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Only the ATLAS admin can do this.' using errcode = '42501';
  end if;
  update public.soldier_join_requests set status = 'declined', decided_by = auth.uid(), decided_at = now()
  where id = p_request_id and status = 'pending'
  returning * into v_request;
  if v_request.id is null then
    raise exception 'That request is no longer waiting.' using errcode = 'P0002';
  end if;
  if v_request.requested_by is not null and v_request.requested_by is distinct from auth.uid() then
    insert into public.notifications (profile_id, title, body, link)
    values (v_request.requested_by, 'Soldier not added',
            'The ATLAS admin didn''t add ' || coalesce(v_request.entered_rank || ' ', '') || coalesce(v_request.entered_last_name, 'the Soldier')
              || '. Check the DoD ID and try again.',
            '/admin/roster');
  end if;
end;
$$;

revoke execute on function check_new_soldier(uuid, text, text, text, text), all_join_requests(),
  accept_join_request(uuid), decline_join_request(uuid) from public, anon;
grant execute on function check_new_soldier(uuid, text, text, text, text), all_join_requests(),
  accept_join_request(uuid), decline_join_request(uuid) to authenticated;
