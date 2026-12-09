
create or replace function public.record_payment(
  p_membership_id uuid,
  p_amount_paise bigint,
  p_method text,
  p_idempotency_key uuid,
  p_reference text default null,
  p_note text default null,
  p_allow_duplicate boolean default false
) returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gym uuid := public.current_gym_id();
  v_ms public.memberships;
  v_set public.gym_settings;
  v_existing public.payments;
  v_row public.payments;
  v_paid bigint;
  v_pending bigint;
  v_today date;
  v_n bigint;
  v_number text;
  v_rate numeric;
  v_taxable bigint;
  v_tax bigint;
begin
  -- Verify gym authorization
  if v_gym is null then
    raise exception 'not_authorized';
  end if;

  -- NULL must not bypass duplicate-payment detection
  if p_allow_duplicate is null then
    raise exception 'invalid_input';
  end if;

  -- Only owners can bypass duplicate-payment detection
  if p_allow_duplicate and not public.is_owner() then
    raise exception 'owner_only';
  end if;

  -- Validate payment input
  if p_idempotency_key is null
   or p_method is null
   or p_method not in ('cash', 'upi', 'card', 'bank_transfer', 'other') then
    raise exception 'invalid_input';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'amount_invalid';
  end if;

  -- Lock membership: process payments one at a time
  select *
  into v_ms
  from public.memberships
  where id = p_membership_id
    and gym_id = v_gym
  for update;

  if not found then
    raise exception 'membership_not_found';
  end if;

  -- Idempotency protection
  select *
  into v_existing
  from public.payments
  where gym_id = v_gym
    and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.membership_id <> p_membership_id
       or v_existing.amount_paise <> p_amount_paise
       or v_existing.kind <> 'payment' then
      raise exception 'idempotency_conflict';
    end if;

    return v_existing;
  end if;

  -- Calculate current paid and pending balance
  select coalesce(
    sum(
      case
        when kind = 'payment' then amount_paise
        when kind = 'reversal' then -amount_paise
      end
    ), 0
  )
  into v_paid
  from public.payments
  where membership_id = p_membership_id;

  v_pending := greatest(v_ms.total_due_paise - v_paid, 0);

  if p_amount_paise > v_pending then
    raise exception 'exceeds_pending'
      using detail = v_pending::text;
  end if;

  -- Detect possible duplicate payment within two minutes
  if not p_allow_duplicate and exists (
    select 1
    from public.payments
    where membership_id = p_membership_id
      and kind = 'payment'
      and amount_paise = p_amount_paise
      and method = p_method
      and occurred_at > now() - interval '2 minutes'
  ) then
    raise exception 'possible_duplicate';
  end if;

  -- Generate receipt number
  select *
  into v_set
  from public.gym_settings
  where gym_id = v_gym;

  v_today := public.gym_today(v_gym);

  v_n := public.next_counter(
    v_gym,
    'receipt:' || public.fy_label(v_today)
  );

  v_number := v_set.receipt_prefix || '/'
    || public.fy_label(v_today) || '/'
    || lpad(v_n::text, 4, '0');

  -- GST calculation
  if v_set.gst_enabled then
    v_rate := v_set.gst_rate_percent;
    v_taxable := round(
      p_amount_paise * 100 / (100 + v_rate)
    );
    v_tax := p_amount_paise - v_taxable;
  end if;

  -- Insert payment record
  insert into public.payments (
    gym_id,
    member_id,
    membership_id,
    kind,
    amount_paise,
    method,
    reference,
    note,
    receipt_number,
    idempotency_key,
    gst_rate_percent,
    taxable_paise,
    tax_paise,
    gstin
  )
  values (
    v_gym,
    v_ms.member_id,
    p_membership_id,
    'payment',
    p_amount_paise,
    p_method,
    nullif(btrim(coalesce(p_reference, '')), ''),
    nullif(btrim(coalesce(p_note, '')), ''),
    v_number,
    p_idempotency_key,
    v_rate,
    v_taxable,
    v_tax,
    case
      when v_set.gst_enabled then v_set.gstin
    end
  )
  returning * into v_row;

  return v_row;
end;
$$;
