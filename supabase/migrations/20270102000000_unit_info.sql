-- A unit's UIC and address, asked for on lots of forms and forgotten by nearly everyone.
-- Entered once by the unit's admins, shown to everyone in the unit on their profile card.

alter table units
  add column uic text check (uic ~ '^[A-Z0-9]{6}$'),
  add column street_address text,
  add column city text,
  add column state text check (state ~ '^[A-Z]{2}$'),
  add column zip_code text check (zip_code ~ '^[0-9]{5}(-[0-9]{4})?$');

-- Only the super-admin writes units directly; a unit's own admins change just these
-- fields, through here. Blank means none.
create function update_unit_info(
  p_unit_id uuid, p_uic text, p_street_address text, p_city text, p_state text, p_zip_code text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not (public.is_unit_admin(p_unit_id) or public.is_super_admin()) then
    raise exception 'Only an admin of this unit can change its info.' using errcode = '42501';
  end if;
  update public.units set
    uic = nullif(upper(regexp_replace(coalesce(p_uic, ''), '\s', '', 'g')), ''),
    street_address = nullif(trim(coalesce(p_street_address, '')), ''),
    city = nullif(trim(coalesce(p_city, '')), ''),
    state = nullif(upper(trim(coalesce(p_state, ''))), ''),
    zip_code = nullif(trim(coalesce(p_zip_code, '')), '')
  where id = p_unit_id;
end;
$$;

revoke execute on function update_unit_info(uuid, text, text, text, text, text) from public, anon;
grant execute on function update_unit_info(uuid, text, text, text, text, text) to authenticated;
