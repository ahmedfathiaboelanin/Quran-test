-- ============================================================================
-- Examinee accountability for rewards and penalties
-- ----------------------------------------------------------------------------
-- When `is_accountable` is true (default), rewards (+500, +200) or penalties
-- (-100, -150, ...) are calculated from monthly mistake totals.
-- When `is_accountable` is false, the examinee is exempt and their amount is 0.
-- ============================================================================

-- 1. Add `is_accountable` column to `examinees` table
alter table public.examinees
  add column if not exists is_accountable boolean not null default true;

comment on column public.examinees.is_accountable is
  'Whether the examinee is accountable for financial rewards and penalties. When false, amount is 0 (exempt).';

-- 2. Update `set_monthly_record_amount` trigger function to respect `is_accountable`
create or replace function public.set_monthly_record_amount()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_is_accountable boolean;
begin
  select coalesce(is_accountable, true) into v_is_accountable
  from public.examinees
  where id = new.examinee_id;

  if v_is_accountable is false then
    new.amount := 0;
  else
    new.amount := public.monthly_amount_for_total(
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
  end if;
  return new;
end;
$$;

-- 3. Trigger to keep monthly_records in sync when examinee accountability is toggled
create or replace function public.sync_examinee_records_amount()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if old.is_accountable is distinct from new.is_accountable then
    if new.is_accountable is false then
      update public.monthly_records
      set amount = 0
      where examinee_id = new.id;
    else
      update public.monthly_records
      set amount = public.monthly_amount_for_total(total_mistakes)
      where examinee_id = new.id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists examinees_sync_records_amount on public.examinees;
create trigger examinees_sync_records_amount
after update of is_accountable on public.examinees
for each row
execute function public.sync_examinee_records_amount();
