-- Require feedback on newly submitted evaluations. Existing historical rows,
-- including evaluations saved without feedback, remain unchanged.
create or replace function public.require_evaluation_feedback_on_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.notes is null or btrim(new.notes) = '' then
    raise exception 'Overall feedback is required to submit an evaluation';
  end if;
  return new;
end;
$$;

drop trigger if exists require_evaluation_feedback_on_insert on public.evaluations;
create trigger require_evaluation_feedback_on_insert
  before insert on public.evaluations
  for each row execute function public.require_evaluation_feedback_on_insert();
