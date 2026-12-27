-- counselings_acknowledge_own lets a Soldier update their own counseling rows, and a
-- policy can't limit which columns. Without this a Soldier could rewrite the counselor's
-- purpose, key points or plan of action. Anyone but an admin may now change only the
-- acknowledgment fields, which is all the app ever sends from the Soldier's side.
create function restrict_counseling_acknowledgment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ack_fields text[] := array['acknowledgment', 'individual_remarks', 'signature_name', 'acknowledged_at'];
begin
  -- No signed-in user means the service role or the SQL editor.
  if auth.uid() is not null and not public.is_admin()
     and (to_jsonb(new) - v_ack_fields) is distinct from (to_jsonb(old) - v_ack_fields) then
    raise exception 'Only the acknowledgment can be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger counselings_restrict_acknowledgment
  before update on counselings
  for each row execute function restrict_counseling_acknowledgment();
