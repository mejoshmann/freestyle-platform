-- Let current admins grant or remove admin privileges, while preventing coaches
-- from promoting themselves through the existing own-profile update policy.
create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.coaches c
    where c.id = auth.uid() and c.is_admin = true
  );
$$;
revoke all on function public.is_current_user_admin() from public;
grant execute on function public.is_current_user_admin() to authenticated;

drop policy if exists "Admins can read all coaches" on public.coaches;
create policy "Admins can read all coaches"
  on public.coaches for select to authenticated
  using (public.is_current_user_admin());

drop policy if exists "Admins can update coach roles" on public.coaches;
create policy "Admins can update coach roles"
  on public.coaches for update to authenticated
  using (public.is_current_user_admin())
  with check (public.is_current_user_admin());

create or replace function public.protect_coach_admin_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_admin is distinct from old.is_admin then
    if auth.role() is distinct from 'service_role' and not public.is_current_user_admin() then
      raise exception 'Only an administrator can change coach admin privileges';
    end if;

    if old.is_admin and not new.is_admin then
      perform pg_advisory_xact_lock(hashtext('coaches-admin-role'));
      if (select count(*) from public.coaches where is_admin = true) <= 1 then
        raise exception 'At least one administrator must remain';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_coach_admin_role on public.coaches;
create trigger protect_coach_admin_role
  before update of is_admin on public.coaches
  for each row execute function public.protect_coach_admin_role();
