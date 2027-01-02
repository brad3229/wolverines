-- Records when each person agreed to ATLAS's Privacy Policy and Terms of Use, and to
-- which version, so a changed version can ask everyone again.

alter table profiles
  add column terms_version text,
  add column terms_accepted_at timestamptz;

-- The signed-in person agrees to a version. Only ever their own row.
create function accept_terms(p_version text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if coalesce(trim(p_version), '') = '' then
    raise exception 'Missing version.' using errcode = '22023';
  end if;
  update public.profiles set terms_version = trim(p_version), terms_accepted_at = now() where id = auth.uid();
end;
$$;

revoke execute on function accept_terms(text) from public, anon;
grant execute on function accept_terms(text) to authenticated;
