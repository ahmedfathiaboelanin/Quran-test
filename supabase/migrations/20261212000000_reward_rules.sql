-- ============================================================================
-- Score reward rules
-- ----------------------------------------------------------------------------
-- 1. A month without any recorded score (absent every time, or nothing entered
--    yet) has a total of 0, which used to earn the "no mistakes" reward
--    (+500). Its score amount is now 0.
-- 2. An unexcused test absence in the month cancels the reward (+500 / +200).
--    Penalties (-100 and below) still apply, and excused absences do not
--    cancel the reward. An absence only counts while its cell has no score.
-- Absence fines are calculated by the app and are not part of this stored
-- amount. Exempt examinees keep an amount of 0.
-- ============================================================================

create or replace function public.monthly_record_has_score(r public.monthly_records)
returns boolean
language sql
immutable
as $$
  select r.week_1 is not null
      or r.week_2 is not null
      or r.week_3 is not null
      or r.week_4 is not null
      or r.week_5 is not null
      or r.monthly_exam is not null;
$$;

create or replace function public.monthly_record_has_unexcused_absence(r public.monthly_records)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
    from public.test_absences a
    where a.sheet_id = r.sheet_id
      and a.examinee_id = r.examinee_id
      and not a.excused
      and (
        case a.slot
          when 'week_1' then r.week_1
          when 'week_2' then r.week_2
          when 'week_3' then r.week_3
          when 'week_4' then r.week_4
          when 'week_5' then r.week_5
          when 'monthly_exam' then r.monthly_exam
        end
      ) is null
  );
$$;

create or replace function public.set_monthly_record_amount()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_is_accountable boolean;
  v_amount numeric;
begin
  select coalesce(is_accountable, true) into v_is_accountable
  from public.examinees
  where id = new.examinee_id;

  if v_is_accountable is false or not public.monthly_record_has_score(new) then
    new.amount := 0;
    return new;
  end if;

  v_amount := public.monthly_amount_for_total(
    coalesce(new.week_1, 0) +
    coalesce(new.week_2, 0) +
    coalesce(new.week_3, 0) +
    coalesce(new.week_4, 0) +
    coalesce(new.week_5, 0) -
    greatest(
      coalesce(new.week_1, 0),
      coalesce(new.week_2, 0),
      coalesce(new.week_3, 0),
      coalesce(new.week_4, 0),
      coalesce(new.week_5, 0)
    ) +
    coalesce(new.monthly_exam, 0)
  );

  if v_amount > 0 and public.monthly_record_has_unexcused_absence(new) then
    v_amount := 0;
  end if;

  new.amount := v_amount;
  return new;
end;
$$;

-- Toggling accountability: touching the rows lets the trigger above recompute.
create or replace function public.sync_examinee_records_amount()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if old.is_accountable is distinct from new.is_accountable then
    update public.monthly_records
    set amount = amount
    where examinee_id = new.id;
  end if;
  return new;
end;
$$;

-- Adding, changing or removing an absence recomputes that month's amount.
create or replace function public.sync_absence_record_amount()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.monthly_records
    set amount = amount
    where sheet_id = old.sheet_id and examinee_id = old.examinee_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.monthly_records
    set amount = amount
    where sheet_id = new.sheet_id and examinee_id = new.examinee_id;
  end if;
  return null;
end;
$$;

drop trigger if exists test_absences_sync_record_amount on public.test_absences;
create trigger test_absences_sync_record_amount
after insert or update or delete on public.test_absences
for each row
execute function public.sync_absence_record_amount();

-- Recompute every stored amount with the new rules.
update public.monthly_records
set amount = amount;
