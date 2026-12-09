-- =====================================================================
-- GymOS V1  |  Migration 2 of 4  |  Views and business functions
--
-- Everything that must be ALL-OR-NOTHING (payments, memberships, check-in)
-- lives here as database functions. The browser cannot write to those
-- tables directly (see migration 3), so these rules cannot be bypassed.
--
-- Error codes are raised as plain messages (e.g. 'exceeds_pending');
-- the React app translates them into friendly text.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Views (security_invoker = RLS of the calling user still applies)
-- ---------------------------------------------------------------------
create or replace view public.membership_summary_v with (security_invoker = true) as
select
  m.id, m.gym_id, m.member_id, m.plan_id, m.plan_name,
  m.start_date, m.end_date, m.price_paise, m.joining_fee_paise, m.total_due_paise,
  m.renewed_from, m.created_at,
  (coalesce(p.received_paise,0) - coalesce(p.reversed_paise,0))::bigint                   as paid_paise,
  coalesce(p.refunded_paise,0)::bigint                                                    as refunded_paise,
  greatest(m.total_due_paise - (coalesce(p.received_paise,0) - coalesce(p.reversed_paise,0)), 0)::bigint as pending_paise,
  t.today,
  (m.end_date - t.today)                                                                  as days_left,
  case
    when t.today < m.start_date                              then 'upcoming'
    when t.today <= m.end_date and (m.end_date - t.today) <= s.reminder_days then 'expiring_soon'
    when t.today <= m.end_date                               then 'active'
    when t.today <= m.end_date + s.grace_days                then 'grace'
    else 'expired'
  end                                                                                     as status
from public.memberships m
join public.gym_settings s on s.gym_id = m.gym_id
cross join lateral (select public.gym_today(m.gym_id) as today) t
left join lateral (
  select
    sum(case when kind = 'payment'  then amount_paise end) as received_paise,
    sum(case when kind = 'reversal' then amount_paise end) as reversed_paise,
    sum(case when kind = 'refund'   then amount_paise end) as refunded_paise
  from public.payments x where x.membership_id = m.id
) p on true;

create or replace view public.member_list_v with (security_invoker = true) as
select
  mem.*,
  cur.id            as membership_id,
  cur.plan_name     as plan_name,
  cur.start_date    as membership_start,
  cur.end_date      as membership_end,
  cur.days_left     as days_left,
  coalesce(cur.status, 'none') as membership_status,
  coalesce((select sum(x.pending_paise) from public.membership_summary_v x where x.member_id = mem.id), 0)::bigint as pending_paise
from public.members mem
left join lateral (
  select * from public.membership_summary_v s
  where s.member_id = mem.id
  order by case s.status when 'active' then 0 when 'expiring_soon' then 0 when 'grace' then 1 when 'upcoming' then 2 else 3 end,
           s.end_date desc
  limit 1
) cur on true;

-- ---------------------------------------------------------------------
-- Date rule used for expiry:  end = start + duration - 1 day  (inclusive)
-- ---------------------------------------------------------------------
create or replace function public.compute_end_date(p_start date, p_value int, p_unit text) returns date
language sql immutable as $$
  select case when p_unit = 'month' then ((p_start + make_interval(months => p_value))::date - 1)
              else (p_start + (p_value - 1)) end
$$;

-- ---------------------------------------------------------------------
-- PUBLIC WEBSITE (callable without login)
-- ---------------------------------------------------------------------
create or replace function public.get_public_site(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_gym public.gyms; v_set public.gym_settings;
begin
  select * into v_gym from public.gyms where slug = lower(p_slug) and status = 'active';
  if not found then return null; end if;
  select * into v_set from public.gym_settings where gym_id = v_gym.id;

  return jsonb_build_object(
    'gym', jsonb_build_object('id', v_gym.id, 'name', v_gym.name, 'slug', v_gym.slug),
    'settings', jsonb_build_object(
      'tagline', v_set.tagline, 'logo_path', v_set.logo_path, 'primary_color', v_set.primary_color,
      'address', v_set.address, 'city', v_set.city, 'phone', v_set.phone, 'email', v_set.email,
      'map_embed_url', v_set.map_embed_url, 'whatsapp_number', v_set.whatsapp_number,
      'support_contact', v_set.support_contact),
    'policies', jsonb_build_object(
      'privacy', v_set.privacy_policy_text, 'terms', v_set.terms_text, 'version', v_set.policy_version),
    'content', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'section', c.section, 'title', c.title,
                                          'body', c.body, 'image_path', c.image_path) order by c.sort_order, c.created_at)
      from public.website_content c where c.gym_id = v_gym.id and c.is_visible), '[]'::jsonb),
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'description', p.description,
                                          'duration_value', p.duration_value, 'duration_unit', p.duration_unit,
                                          'price_paise', p.price_paise, 'joining_fee_paise', p.joining_fee_paise)
                       order by p.sort_order, p.price_paise)
      from public.membership_plans p where p.gym_id = v_gym.id and p.is_active and p.show_on_website), '[]'::jsonb)
  );
end $$;

create or replace function public.submit_enquiry(
  p_slug text, p_name text, p_phone text, p_email text default null,
  p_message text default null, p_plan_id uuid default null, p_honeypot text default null
) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_gym uuid; v_phone text := regexp_replace(coalesce(p_phone,''), '[\s-]', '', 'g');
begin
  if p_honeypot is not null and btrim(p_honeypot) <> '' then return true; end if;   -- bots: pretend success
  select id into v_gym from public.gyms where slug = lower(p_slug) and status = 'active';
  if v_gym is null then raise exception 'gym_not_found'; end if;

  if char_length(btrim(coalesce(p_name,''))) < 2 or v_phone !~ '^\+?[0-9]{7,15}$'
     or char_length(coalesce(p_message,'')) > 1000 then
    raise exception 'invalid_input';
  end if;

  -- simple abuse protection
  if (select count(*) from public.enquiries where gym_id = v_gym and phone = v_phone and created_at > now() - interval '1 hour') >= 3
     or (select count(*) from public.enquiries where gym_id = v_gym and created_at > now() - interval '1 hour') >= 100 then
    raise exception 'rate_limited';
  end if;

  insert into public.enquiries (gym_id, name, phone, email, message, interested_plan_id)
  values (v_gym, btrim(p_name), v_phone, nullif(btrim(coalesce(p_email,'')), ''), nullif(btrim(coalesce(p_message,'')), ''),
          (select id from public.membership_plans where id = p_plan_id and gym_id = v_gym));
  return true;
end $$;

-- ---------------------------------------------------------------------
-- MEMBERSHIPS
-- ---------------------------------------------------------------------
create or replace function public.assign_membership(
  p_member_id uuid, p_plan_id uuid, p_start_date date default null, p_waive_joining_fee boolean default false
) returns public.memberships
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := public.current_gym_id(); v_role text := public.current_gym_role();
  v_member public.members; v_plan public.membership_plans; v_last public.memberships;
  v_today date; v_start date; v_fee bigint; v_row public.memberships;
begin
  if v_gym is null then raise exception 'not_authorized'; end if;
  select * into v_member from public.members where id = p_member_id and gym_id = v_gym for update;
  if not found then raise exception 'member_not_found'; end if;
  if v_member.status <> 'active' then raise exception 'member_inactive'; end if;
  select * into v_plan from public.membership_plans where id = p_plan_id and gym_id = v_gym;
  if not found then raise exception 'plan_not_found'; end if;
  if not v_plan.is_active then raise exception 'plan_inactive'; end if;

  v_today := public.gym_today(v_gym);
  select * into v_last from public.memberships where member_id = p_member_id order by end_date desc limit 1;

  -- default start: today, or the day after the current membership ends (a renewal)
  v_start := coalesce(p_start_date,
                      case when v_last.id is not null and v_last.end_date >= v_today then v_last.end_date + 1 else v_today end);

  -- joining fee: first membership only; waiving it is an owner decision
  if p_waive_joining_fee and v_role <> 'owner' then raise exception 'owner_only'; end if;
  v_fee := case when v_last.id is null and not p_waive_joining_fee then v_plan.joining_fee_paise else 0 end;

  begin
    insert into public.memberships (gym_id, member_id, plan_id, plan_name, start_date, end_date,
                                    price_paise, joining_fee_paise, renewed_from)
    values (v_gym, p_member_id, v_plan.id, v_plan.name, v_start,
            public.compute_end_date(v_start, v_plan.duration_value, v_plan.duration_unit),
            v_plan.price_paise, v_fee, v_last.id)
    returning * into v_row;
  exception when exclusion_violation then
    raise exception 'overlapping_membership';
  end;
  return v_row;
end $$;

-- Owner only. Used for "extend by N days" and "end membership early".
create or replace function public.adjust_membership_end(p_membership_id uuid, p_new_end date, p_reason text)
returns public.memberships
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := public.current_gym_id(); v_row public.memberships;
begin
  if v_gym is null then raise exception 'not_authorized'; end if;
  if not public.is_owner() then raise exception 'owner_only'; end if;
  if char_length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'reason_required'; end if;
  select * into v_row from public.memberships where id = p_membership_id and gym_id = v_gym for update;
  if not found then raise exception 'membership_not_found'; end if;
  if p_new_end < v_row.start_date then raise exception 'invalid_input'; end if;
  begin
    update public.memberships set end_date = p_new_end where id = p_membership_id returning * into v_row;
  exception when exclusion_violation then
    raise exception 'overlapping_membership';
  end;
  return v_row;
end $$;

-- ---------------------------------------------------------------------
-- PAYMENTS
-- Rules (documented in docs/payments.md):
--  * paid = payments - reversals ;  pending = max(due - paid, 0)
--  * a payment may never exceed the pending balance (no overpayment)
--  * double submits are blocked by idempotency key, look-alikes by a 2-minute guard
--  * rows are never edited or deleted; corrections are refunds / reversals
-- ---------------------------------------------------------------------
create or replace function public.record_payment(
  p_membership_id uuid, p_amount_paise bigint, p_method text, p_idempotency_key uuid,
  p_reference text default null, p_note text default null, p_allow_duplicate boolean default false
) returns public.payments
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := public.current_gym_id();
  v_ms public.memberships; v_set public.gym_settings; v_existing public.payments; v_row public.payments;
  v_paid bigint; v_pending bigint; v_today date; v_n bigint; v_number text;
  v_rate numeric; v_taxable bigint; v_tax bigint;
begin
  if v_gym is null then raise exception 'not_authorized'; end if;
  if p_idempotency_key is null or p_method not in ('cash','upi','card','bank_transfer','other') then raise exception 'invalid_input'; end if;
  if p_amount_paise is null or p_amount_paise <= 0 then raise exception 'amount_invalid'; end if;

  -- lock the membership: payments for one membership are processed one at a time
  select * into v_ms from public.memberships where id = p_membership_id and gym_id = v_gym for update;
  if not found then raise exception 'membership_not_found'; end if;

  select * into v_existing from public.payments where gym_id = v_gym and idempotency_key = p_idempotency_key;
  if found then   -- same click sent twice: return the original, create nothing new
    if v_existing.membership_id <> p_membership_id or v_existing.amount_paise <> p_amount_paise or v_existing.kind <> 'payment' then
      raise exception 'idempotency_conflict';
    end if;
    return v_existing;
  end if;

  select coalesce(sum(case when kind='payment' then amount_paise when kind='reversal' then -amount_paise end),0)
    into v_paid from public.payments where membership_id = p_membership_id;
  v_pending := greatest(v_ms.total_due_paise - v_paid, 0);
  if p_amount_paise > v_pending then raise exception 'exceeds_pending' using detail = v_pending::text; end if;

  if not p_allow_duplicate and exists (
       select 1 from public.payments
       where membership_id = p_membership_id and kind = 'payment' and amount_paise = p_amount_paise
         and method = p_method and occurred_at > now() - interval '2 minutes') then
    raise exception 'possible_duplicate';
  end if;

  select * into v_set from public.gym_settings where gym_id = v_gym;
  v_today := public.gym_today(v_gym);
  v_n := public.next_counter(v_gym, 'receipt:' || public.fy_label(v_today));
  v_number := v_set.receipt_prefix || '/' || public.fy_label(v_today) || '/' || lpad(v_n::text, 4, '0');

  if v_set.gst_enabled then          -- prices are GST-inclusive; split the amount
    v_rate := v_set.gst_rate_percent;
    v_taxable := round(p_amount_paise * 100 / (100 + v_rate));
    v_tax := p_amount_paise - v_taxable;
  end if;

  insert into public.payments (gym_id, member_id, membership_id, kind, amount_paise, method, reference, note,
                               receipt_number, idempotency_key, gst_rate_percent, taxable_paise, tax_paise, gstin)
  values (v_gym, v_ms.member_id, p_membership_id, 'payment', p_amount_paise, p_method,
          nullif(btrim(coalesce(p_reference,'')),''), nullif(btrim(coalesce(p_note,'')),''),
          v_number, p_idempotency_key, v_rate, v_taxable, v_tax, case when v_set.gst_enabled then v_set.gstin end)
  returning * into v_row;
  return v_row;
end $$;

-- shared by refund + reversal
create or replace function public._record_credit(
  p_kind text, p_payment_id uuid, p_amount_paise bigint, p_method text, p_reason text,
  p_idempotency_key uuid, p_reference text
) returns public.payments
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := public.current_gym_id(); v_orig public.payments; v_existing public.payments; v_row public.payments;
  v_set public.gym_settings; v_adjusted bigint; v_n bigint; v_number text; v_taxable bigint; v_tax bigint; v_today date;
begin
  if v_gym is null then raise exception 'not_authorized'; end if;
  if not public.is_owner() then raise exception 'owner_only'; end if;
  if p_idempotency_key is null then raise exception 'invalid_input'; end if;
  if char_length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'reason_required'; end if;

  select * into v_orig from public.payments where id = p_payment_id and gym_id = v_gym and kind = 'payment' for update;
  if not found then raise exception 'payment_not_found'; end if;

  select * into v_existing from public.payments where gym_id = v_gym and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.refund_of is distinct from p_payment_id or v_existing.kind <> p_kind then raise exception 'idempotency_conflict'; end if;
    return v_existing;
  end if;

  select coalesce(sum(amount_paise),0) into v_adjusted from public.payments where refund_of = p_payment_id;
  if p_kind = 'reversal' then
    if v_adjusted > 0 then raise exception 'already_adjusted'; end if;
    p_amount_paise := v_orig.amount_paise;
  else
    if p_amount_paise is null or p_amount_paise <= 0 then raise exception 'amount_invalid'; end if;
    if p_amount_paise > v_orig.amount_paise - v_adjusted then
      raise exception 'exceeds_refundable' using detail = (v_orig.amount_paise - v_adjusted)::text;
    end if;
  end if;

  select * into v_set from public.gym_settings where gym_id = v_gym;
  v_today := public.gym_today(v_gym);
  v_n := public.next_counter(v_gym, 'credit:' || public.fy_label(v_today));
  v_number := 'CRN/' || public.fy_label(v_today) || '/' || lpad(v_n::text, 4, '0');

  if v_orig.gst_rate_percent is not null then
    v_taxable := round(p_amount_paise * 100 / (100 + v_orig.gst_rate_percent));
    v_tax := p_amount_paise - v_taxable;
  end if;

  insert into public.payments (gym_id, member_id, membership_id, kind, refund_of, amount_paise, method, reference, reason,
                               receipt_number, idempotency_key, gst_rate_percent, taxable_paise, tax_paise, gstin)
  values (v_gym, v_orig.member_id, v_orig.membership_id, p_kind, p_payment_id, p_amount_paise,
          coalesce(p_method, v_orig.method), nullif(btrim(coalesce(p_reference,'')),''), btrim(p_reason),
          v_number, p_idempotency_key, v_orig.gst_rate_percent, v_taxable, v_tax, v_orig.gstin)
  returning * into v_row;
  return v_row;
end $$;

create or replace function public.record_refund(
  p_payment_id uuid, p_amount_paise bigint, p_method text, p_reason text, p_idempotency_key uuid, p_reference text default null
) returns public.payments language sql security definer set search_path = public as $$
  select * from public._record_credit('refund', p_payment_id, p_amount_paise, p_method, p_reason, p_idempotency_key, p_reference)
$$;

create or replace function public.reverse_payment(p_payment_id uuid, p_reason text, p_idempotency_key uuid)
returns public.payments language sql security definer set search_path = public as $$
  select * from public._record_credit('reversal', p_payment_id, null, null, p_reason, p_idempotency_key, null)
$$;

-- ---------------------------------------------------------------------
-- ATTENDANCE  (one check-in per member per gym-local day)
-- ---------------------------------------------------------------------
create or replace function public.check_in(p_member_id uuid, p_override boolean default false, p_reason text default null)
returns public.attendance
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := public.current_gym_id(); v_role text := public.current_gym_role();
  v_member public.members; v_ok boolean; v_row public.attendance;
begin
  if v_gym is null then raise exception 'not_authorized'; end if;
  select * into v_member from public.members where id = p_member_id and gym_id = v_gym;
  if not found then raise exception 'member_not_found'; end if;
  if v_member.status <> 'active' then raise exception 'member_inactive'; end if;

  select exists (select 1 from public.membership_summary_v s
                 where s.member_id = p_member_id and s.status in ('active','expiring_soon','grace')) into v_ok;
  if not v_ok then
    if not p_override then raise exception 'membership_expired'; end if;
    if v_role <> 'owner' then raise exception 'owner_only'; end if;
    if char_length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'reason_required'; end if;
  end if;

  begin
    insert into public.attendance (gym_id, member_id, check_in_date, override, override_reason)
    values (v_gym, p_member_id, public.gym_today(v_gym), not v_ok, case when not v_ok then btrim(p_reason) end)
    returning * into v_row;
  exception when unique_violation then
    raise exception 'already_checked_in';
  end;
  return v_row;
end $$;

-- ---------------------------------------------------------------------
-- DASHBOARD  (every number is computed from real rows)
-- Revenue figures are returned to owners only.
-- ---------------------------------------------------------------------
create or replace function public.dashboard_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_gym uuid := public.current_gym_id(); v_role text := public.current_gym_role();
  v_today date; v_tz text; v_month_start date; r jsonb;
begin
  if v_gym is null then raise exception 'not_authorized'; end if;
  v_today := public.gym_today(v_gym);
  select timezone into v_tz from public.gyms where id = v_gym;
  v_month_start := date_trunc('month', v_today)::date;

  r := jsonb_build_object('role', v_role, 'today', v_today);

  r := r || jsonb_build_object(
    'total_members',        (select count(*) from public.members where gym_id = v_gym),
    'active_members',       (select count(*) from public.members where gym_id = v_gym and status = 'active'),
    'members_with_valid_membership', (select count(*) from public.member_list_v l where l.gym_id = v_gym and l.status = 'active' and l.membership_status in ('active','expiring_soon','grace')),
    'expired_memberships',  (select count(*) from public.member_list_v l where l.gym_id = v_gym and l.status = 'active' and l.membership_status = 'expired'),
    'expiring_soon',        (select count(*) from public.member_list_v l where l.gym_id = v_gym and l.status = 'active' and l.membership_status = 'expiring_soon'),
    'today_attendance',     (select count(*) from public.attendance where gym_id = v_gym and check_in_date = v_today),
    'new_registrations_month', (select count(*) from public.members where gym_id = v_gym and joined_on >= v_month_start),
    'pending_paise',        (select coalesce(sum(s.pending_paise),0) from public.membership_summary_v s join public.members m on m.id = s.member_id where s.gym_id = v_gym and m.status = 'active'));

  r := r || jsonb_build_object(
    'attendance_series', (
      select coalesce(jsonb_agg(jsonb_build_object('date', d::date, 'count', coalesce(a.c,0)) order by d), '[]'::jsonb)
      from generate_series(v_today - 13, v_today, interval '1 day') d
      left join (select check_in_date, count(*) c from public.attendance where gym_id = v_gym group by 1) a on a.check_in_date = d::date),
    'plan_distribution', (
      select coalesce(jsonb_agg(jsonb_build_object('plan', plan_name, 'count', c) order by c desc), '[]'::jsonb)
      from (select s.plan_name, count(*) c from public.membership_summary_v s
            where s.gym_id = v_gym and s.status in ('active','expiring_soon','grace') group by s.plan_name) x),
    'recent_registrations', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      from (select id, member_code, full_name, joined_on from public.members where gym_id = v_gym order by created_at desc limit 5) x),
    'upcoming_expiries', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      from (select id, member_code, full_name, membership_end, days_left, plan_name from public.member_list_v
            where gym_id = v_gym and status = 'active' and membership_status = 'expiring_soon' order by membership_end limit 8) x));

  if v_role = 'owner' then
    r := r || jsonb_build_object(
      'monthly_revenue_paise', (select coalesce(sum(case when kind='payment' then amount_paise else -amount_paise end),0)
                                from public.payments where gym_id = v_gym and (occurred_at at time zone v_tz)::date >= v_month_start),
      'revenue_series', (
        select coalesce(jsonb_agg(jsonb_build_object('month', to_char(mth,'YYYY-MM'), 'net_paise', coalesce(p.net,0)) order by mth), '[]'::jsonb)
        from generate_series(v_month_start - interval '5 months', v_month_start, interval '1 month') mth
        left join (select date_trunc('month', occurred_at at time zone v_tz)::date mm,
                          sum(case when kind='payment' then amount_paise else -amount_paise end) net
                   from public.payments where gym_id = v_gym group by 1) p on p.mm = mth::date),
      'recent_payments', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from (select p.id, p.kind, p.amount_paise, p.method, p.receipt_number, p.occurred_at, m.full_name, m.member_code
              from public.payments p join public.members m on m.id = p.member_id
              where p.gym_id = v_gym order by p.occurred_at desc limit 5) x));
  end if;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- REPORT: monthly net revenue (owner only)
-- net = payments - refunds - reversals, counted in the month the entry was made
-- ---------------------------------------------------------------------
create or replace function public.report_monthly_revenue(p_months int default 12)
returns table (month date, collected_paise bigint, refunded_paise bigint, reversed_paise bigint, net_paise bigint, payment_count bigint)
language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid := public.current_gym_id(); v_tz text; v_start date;
begin
  if v_gym is null then raise exception 'not_authorized'; end if;
  if not public.is_owner() then raise exception 'owner_only'; end if;
  select timezone into v_tz from public.gyms where id = v_gym;
  v_start := date_trunc('month', public.gym_today(v_gym))::date;
  return query
  select m::date,
         coalesce(sum(p.amount_paise) filter (where p.kind='payment'),0)::bigint,
         coalesce(sum(p.amount_paise) filter (where p.kind='refund'),0)::bigint,
         coalesce(sum(p.amount_paise) filter (where p.kind='reversal'),0)::bigint,
         coalesce(sum(case when p.kind='payment' then p.amount_paise else -p.amount_paise end),0)::bigint,
         count(p.id) filter (where p.kind='payment')
  from generate_series(v_start - make_interval(months => greatest(p_months,1) - 1), v_start, interval '1 month') m
  left join public.payments p on p.gym_id = v_gym and date_trunc('month', p.occurred_at at time zone v_tz)::date = m::date
  group by m order by m desc;
end $$;

-- ---------------------------------------------------------------------
-- ONBOARDING (service role only - run by you, never by the browser)
-- ---------------------------------------------------------------------
create or replace function public.admin_create_gym(p_name text, p_slug text, p_owner_user_id uuid, p_owner_email text default null,
                                                    p_owner_name text default null, p_timezone text default 'Asia/Kolkata')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then raise exception 'invalid_timezone'; end if;
  insert into public.gyms (name, slug, timezone) values (btrim(p_name), lower(p_slug), p_timezone) returning id into v_id;
  insert into public.gym_settings (gym_id, privacy_policy_text, terms_text) values (v_id,
    E'DRAFT - replace with your reviewed privacy policy before launch.\n\nWe collect your name, phone, email, address, emergency contact, photo, attendance and payment records to run your gym membership. We do not sell your data. You may ask us to correct, export or delete your data by contacting the gym.',
    E'DRAFT - replace with your reviewed terms before launch.\n\nMembership fees are as displayed at the time of purchase. Refunds are at the gym''s discretion.');
  insert into public.profiles (id, full_name, email) values (p_owner_user_id, p_owner_name, p_owner_email)
    on conflict (id) do update set full_name = coalesce(excluded.full_name, public.profiles.full_name), email = coalesce(excluded.email, public.profiles.email);
  insert into public.gym_users (gym_id, user_id, role) values (v_id, p_owner_user_id, 'owner');
  insert into public.website_content (gym_id, section, title, body, sort_order) values
    (v_id, 'hero',  'Welcome to ' || btrim(p_name), 'Train hard. Stay consistent. Join our community today.', 0),
    (v_id, 'about', 'About us', 'Tell visitors about your gym, your story and what makes you different. Edit this from Settings > Website.', 0);
  return v_id;
end $$;
