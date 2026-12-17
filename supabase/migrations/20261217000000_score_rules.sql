-- ============================================================================
-- Editable scoring rules
-- ----------------------------------------------------------------------------
-- The examiner edits these in the app's settings. They are stored in
-- app_settings under the key `score_rules`:
--   weights            points per wrong response / prompt / hesitation
--                      (used by the app when it scores a test or recitation)
--   dropHighestWeek    drop the worst week when adding up the month
--   perfectAmount      amount for a total of exactly 0
--   tiers              [{op: "lte"|"lt", limit, amount}, ...], first match wins
--   perMistakePenalty  past every tier: amount = -(total * perMistakePenalty)
-- Without the row, the previous fixed rules apply (identical defaults).
--
-- total_mistakes was a generated column; generated columns cannot read
-- settings, so it is now a plain column kept up to date by the amount trigger.
-- Saving the rules recomputes every stored total and amount.
-- Needs 20261210000000_app_settings_fines.sql (the app_settings table).
-- ============================================================================

insert into public.app_settings (key, value)
values (
  'score_rules',
  '{
    "weights": {"response": 1, "prompt": 0.5, "hesitation": 0.25},
    "dropHighestWeek": true,
    "perfectAmount": 500,
    "tiers": [
      {"op": "lte", "limit": 1, "amount": 200},
      {"op": "lt",  "limit": 3, "amount": 0},
      {"op": "lt",  "limit": 4, "amount": -100},
      {"op": "lt",  "limit": 5, "amount": -150},
      {"op": "lt",  "limit": 6, "amount": -250}
    ],
    "perMistakePenalty": 100
  }'::jsonb
)
on conflict (key) do nothing;

-- 1. Amount for a total, read from the rules (falls back to the old rules).
create or replace function public.monthly_amount_for_total(total numeric)
returns numeric
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_rules jsonb;
  v_tier jsonb;
  v_limit numeric;
  v_total numeric := greatest(coalesce(total, 0), 0);
begin
  select value into v_rules from public.app_settings where key = 'score_rules';

  if v_rules is null then
    return case
      when v_total = 0 then 500
      when v_total <= 1 then 200
      when v_total < 3 then 0
      when v_total < 4 then -100
      when v_total < 5 then -150
      when v_total < 6 then -250
      else -round(v_total * 100, 2)
    end;
  end if;

  if v_total = 0 then
    return coalesce((v_rules ->> 'perfectAmount')::numeric, 500);
  end if;

  for v_tier in select * from jsonb_array_elements(coalesce(v_rules -> 'tiers', '[]'::jsonb))
  loop
    v_limit := (v_tier ->> 'limit')::numeric;
    if (v_tier ->> 'op') = 'lt' then
      if v_total < v_limit then
        return (v_tier ->> 'amount')::numeric;
      end if;
    elsif v_total <= v_limit then
      return (v_tier ->> 'amount')::numeric;
    end if;
  end loop;

  return -round(v_total * coalesce((v_rules ->> 'perMistakePenalty')::numeric, 100), 2);
end;
$$;

-- 2. Whether the worst week is dropped.
create or replace function public.score_rules_drop_highest_week()
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(
    (select (value ->> 'dropHighestWeek')::boolean
     from public.app_settings
     where key = 'score_rules'),
    true
  );
$$;

-- 3. total_mistakes becomes a plain column filled by the trigger below.
alter table public.monthly_records
  drop column if exists total_mistakes;

alter table public.monthly_records
  add column total_mistakes numeric(10, 2) not null default 0;

comment on column public.monthly_records.total_mistakes is
  'Sum of recorded weeks (minus the highest week when the score rules say so) plus monthly_exam; kept by trigger.';

-- 4. Total and amount on every insert/update.
create or replace function public.set_monthly_record_amount()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_is_accountable boolean;
  v_total numeric;
  v_amount numeric;
begin
  v_total :=
    coalesce(new.week_1, 0) +
    coalesce(new.week_2, 0) +
    coalesce(new.week_3, 0) +
    coalesce(new.week_4, 0) +
    coalesce(new.week_5, 0) -
    case when public.score_rules_drop_highest_week() then
      greatest(
        coalesce(new.week_1, 0),
        coalesce(new.week_2, 0),
        coalesce(new.week_3, 0),
        coalesce(new.week_4, 0),
        coalesce(new.week_5, 0)
      )
    else 0 end +
    coalesce(new.monthly_exam, 0);
  new.total_mistakes := round(v_total, 2);

  select coalesce(is_accountable, true) into v_is_accountable
  from public.examinees
  where id = new.examinee_id;

  if v_is_accountable is false or not public.monthly_record_has_score(new) then
    new.amount := 0;
    return new;
  end if;

  v_amount := public.monthly_amount_for_total(new.total_mistakes);

  if v_amount > 0 and public.monthly_record_has_unexcused_absence(new) then
    v_amount := 0;
  end if;

  new.amount := v_amount;
  return new;
end;
$$;

-- 5. Saving the score rules recomputes every stored total and amount.
create or replace function public.recompute_records_on_score_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.key = 'score_rules' then
    update public.monthly_records set amount = amount;
  end if;
  return null;
end;
$$;

drop trigger if exists app_settings_recompute_scores on public.app_settings;
create trigger app_settings_recompute_scores
after insert or update on public.app_settings
for each row
execute function public.recompute_records_on_score_rules();

-- 6. Fill the new column for existing rows.
update public.monthly_records
set amount = amount;
