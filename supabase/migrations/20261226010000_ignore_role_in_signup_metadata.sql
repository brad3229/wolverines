-- The profile's role was copied from user metadata, which whoever creates the
-- account controls -- a public sign-up could ask for 'admin' and get it. New
-- accounts are always Soldiers; promotion goes through set-user-role.
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role) values (new.id, 'soldier');
  return new;
end;
$$;
