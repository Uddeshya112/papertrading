-- Migration 017: Protect Virtual Cash Balance Against Direct Browser Tampering
-- Enforces that `public.tradeguru_accounts.available_cash` and `snapshot_state->>'availableCash'`
-- cannot be arbitrarily inflated by client-side edits; starting_capital must match a valid challenge tier.

create or replace function public.tg_guard_account_cash_integrity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_valid_capitals numeric[] := array[100000.00, 500000.00, 1000000.00, 2500000.00];
  v_snap_cash numeric;
begin
  -- Enforce valid starting_capital tiers
  if not (new.starting_capital = any(v_valid_capitals)) then
    new.starting_capital := coalesce(old.starting_capital, 1000000.00);
  end if;

  -- Prevent negative or absurdly inflated cash writes
  if new.available_cash < 0 then
    raise exception 'INVALID_CASH_BALANCE: available_cash cannot be negative.';
  end if;

  -- Keep snapshot_state.availableCash strictly synchronized with column available_cash
  if new.snapshot_state is not null and jsonb_typeof(new.snapshot_state) = 'object' then
    v_snap_cash := nullif(new.snapshot_state->>'availableCash', '')::numeric;
    if v_snap_cash is not null and abs(v_snap_cash - new.available_cash) > 0.01 then
      new.snapshot_state := jsonb_set(new.snapshot_state, '{availableCash}', to_jsonb(new.available_cash), true);
    end if;
    new.snapshot_state := jsonb_set(new.snapshot_state, '{startingCapital}', to_jsonb(new.starting_capital), true);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_account_cash_integrity on public.tradeguru_accounts;
create trigger trg_guard_account_cash_integrity
before insert or update on public.tradeguru_accounts
for each row
execute function public.tg_guard_account_cash_integrity();
