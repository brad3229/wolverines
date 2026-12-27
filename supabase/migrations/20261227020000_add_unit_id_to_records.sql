-- Multi-unit stage 2: every unit-owned record says which unit it belongs to. Policies
-- don't use unit_id yet (stage 3), so no one's access changes here.
--
-- Records about the person follow them between units and get no unit_id: soldiers,
-- profiles, aft_tests, weapons_qualifications, notifications, notification_settings and
-- push_subscriptions.
--
-- Records under a drill event or task list take their parent's unit, and a composite
-- foreign key keeps the two from ever disagreeing (a unit's attendance can't point at
-- another unit's drill).

-- Temporary bridge until the app passes unit_id (stage 4): the only unit, or null once
-- there are several, so an insert that names no unit then fails instead of guessing.
create function sole_unit_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(*) = 1 then min(id::text)::uuid end from public.units;
$$;

-- Fills a child's unit_id from its parent. Arguments: parent table, foreign key column.
create function set_unit_id_from_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_id uuid := (to_jsonb(new) ->> tg_argv[1])::uuid;
begin
  if new.unit_id is null and v_parent_id is not null then
    execute format('select unit_id from public.%I where id = $1', tg_argv[0])
      into new.unit_id
      using v_parent_id;
  end if;
  return new;
end;
$$;

-- Column defaults run as the inserting user, so they need sole_unit_id().
revoke execute on function sole_unit_id(), set_unit_id_from_parent() from public, anon;
revoke execute on function set_unit_id_from_parent() from authenticated;
grant execute on function sole_unit_id() to authenticated;

-- Top-level records.
alter table drill_events add column unit_id uuid references units (id) on delete restrict default sole_unit_id();
alter table task_lists add column unit_id uuid references units (id) on delete restrict default sole_unit_id();
alter table counselings add column unit_id uuid references units (id) on delete restrict default sole_unit_id();
alter table pay_issues add column unit_id uuid references units (id) on delete restrict default sole_unit_id();
alter table gear_requests add column unit_id uuid references units (id) on delete restrict default sole_unit_id();
alter table edit_requests add column unit_id uuid references units (id) on delete restrict default sole_unit_id();
alter table readiness_snapshots add column unit_id uuid references units (id) on delete restrict default sole_unit_id();

-- Children.
alter table attendance add column unit_id uuid;
alter table suta_requests add column unit_id uuid;
alter table task_items add column unit_id uuid;
alter table task_list_assignments add column unit_id uuid;
alter table soldier_task_completions add column unit_id uuid;

-- Everything so far belongs to the one unit.
update drill_events set unit_id = sole_unit_id();
update task_lists set unit_id = sole_unit_id();
update counselings set unit_id = sole_unit_id();
update pay_issues set unit_id = sole_unit_id();
update gear_requests set unit_id = sole_unit_id();
update edit_requests set unit_id = sole_unit_id();
update readiness_snapshots set unit_id = sole_unit_id();
update attendance c set unit_id = p.unit_id from drill_events p where p.id = c.drill_event_id;
update suta_requests c set unit_id = p.unit_id from drill_events p where p.id = c.drill_event_id;
update task_items c set unit_id = p.unit_id from task_lists p where p.id = c.task_list_id;
update task_list_assignments c set unit_id = p.unit_id from task_lists p where p.id = c.task_list_id;
update soldier_task_completions c set unit_id = p.unit_id from task_items p where p.id = c.task_item_id;

alter table drill_events alter column unit_id set not null;
alter table task_lists alter column unit_id set not null;
alter table counselings alter column unit_id set not null;
alter table pay_issues alter column unit_id set not null;
alter table gear_requests alter column unit_id set not null;
alter table edit_requests alter column unit_id set not null;
alter table readiness_snapshots alter column unit_id set not null;
alter table attendance alter column unit_id set not null;
alter table suta_requests alter column unit_id set not null;
alter table task_items alter column unit_id set not null;
alter table task_list_assignments alter column unit_id set not null;
alter table soldier_task_completions alter column unit_id set not null;

-- Parents expose (id, unit_id) so children can reference both.
alter table drill_events add constraint drill_events_id_unit_key unique (id, unit_id);
alter table task_lists add constraint task_lists_id_unit_key unique (id, unit_id);
alter table task_items add constraint task_items_id_unit_key unique (id, unit_id);

alter table attendance add constraint attendance_drill_event_unit_fkey
  foreign key (drill_event_id, unit_id) references drill_events (id, unit_id) on delete cascade;
alter table suta_requests add constraint suta_requests_drill_event_unit_fkey
  foreign key (drill_event_id, unit_id) references drill_events (id, unit_id) on delete cascade;
alter table task_items add constraint task_items_task_list_unit_fkey
  foreign key (task_list_id, unit_id) references task_lists (id, unit_id) on delete cascade;
alter table task_list_assignments add constraint task_list_assignments_task_list_unit_fkey
  foreign key (task_list_id, unit_id) references task_lists (id, unit_id) on delete cascade;
alter table soldier_task_completions add constraint soldier_task_completions_task_item_unit_fkey
  foreign key (task_item_id, unit_id) references task_items (id, unit_id) on delete cascade;

create trigger attendance_set_unit_id before insert on attendance
  for each row execute function set_unit_id_from_parent('drill_events', 'drill_event_id');
create trigger suta_requests_set_unit_id before insert on suta_requests
  for each row execute function set_unit_id_from_parent('drill_events', 'drill_event_id');
create trigger task_items_set_unit_id before insert on task_items
  for each row execute function set_unit_id_from_parent('task_lists', 'task_list_id');
create trigger task_list_assignments_set_unit_id before insert on task_list_assignments
  for each row execute function set_unit_id_from_parent('task_lists', 'task_list_id');
create trigger soldier_task_completions_set_unit_id before insert on soldier_task_completions
  for each row execute function set_unit_id_from_parent('task_items', 'task_item_id');

-- Months are per unit now. The app still upserts on month alone, so the old unique key
-- stays until stage 4 switches it to (unit_id, month).
alter table readiness_snapshots add constraint readiness_snapshots_unit_month_key unique (unit_id, month);

-- Policies in stage 3 filter on unit_id.
create index drill_events_unit_id_idx on drill_events (unit_id);
create index task_lists_unit_id_idx on task_lists (unit_id);
create index counselings_unit_id_idx on counselings (unit_id);
create index pay_issues_unit_id_idx on pay_issues (unit_id);
create index gear_requests_unit_id_idx on gear_requests (unit_id);
create index edit_requests_unit_id_idx on edit_requests (unit_id);
create index attendance_unit_id_idx on attendance (unit_id);
create index suta_requests_unit_id_idx on suta_requests (unit_id);
create index task_items_unit_id_idx on task_items (unit_id);
create index task_list_assignments_unit_id_idx on task_list_assignments (unit_id);
create index soldier_task_completions_unit_id_idx on soldier_task_completions (unit_id);
