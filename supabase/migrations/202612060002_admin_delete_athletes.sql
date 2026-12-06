-- Let admins permanently remove an athlete when no evaluation history exists.
-- Historical profiles stay archivable so past evaluations remain readable.
create or replace function public.admin_delete_athlete(p_athlete_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator access required';
  end if;

  if not exists (select 1 from public.athletes where id = p_athlete_id) then
    raise exception 'Athlete not found';
  end if;

  if exists (select 1 from public.athletes where id = p_athlete_id and is_demo) then
    raise exception 'Practice athletes cannot be deleted from the admin athlete list';
  end if;

  if exists (select 1 from public.evaluations where athlete_id = p_athlete_id) then
    raise exception 'This athlete has evaluation history. Archive the athlete to preserve it.';
  end if;

  delete from public.season_athletes where athlete_id = p_athlete_id;
  delete from public.athletes where id = p_athlete_id;
end;
$$;

revoke all on function public.admin_delete_athlete(uuid) from public;
grant execute on function public.admin_delete_athlete(uuid) to authenticated;
