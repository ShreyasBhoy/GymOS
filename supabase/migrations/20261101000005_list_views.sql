-- =====================================================================
-- GymOS V1  |  Migration 5  |  Read-only list views + collections summary
-- Views run with the caller's rights (security_invoker) so RLS still applies.
-- =====================================================================
create or replace view public.payments_v with (security_invoker = true) as
select p.id, p.gym_id, p.member_id, p.membership_id, p.kind, p.refund_of, p.amount_paise, p.method,
       p.reference, p.note, p.reason, p.receipt_number, p.gst_rate_percent, p.taxable_paise, p.tax_paise,
       p.gstin, p.occurred_at, p.recorded_by,
       m.full_name as member_name, m.member_code, ms.plan_name,
       pr.full_name as recorded_by_name
from public.payments p
join public.members m on m.id = p.member_id
join public.memberships ms on ms.id = p.membership_id
left join public.profiles pr on pr.id = p.recorded_by;

create or replace view public.attendance_v with (security_invoker = true) as
select a.id, a.gym_id, a.member_id, a.check_in_at, a.check_in_date, a.method, a.override, a.override_reason,
       m.full_name as member_name, m.member_code, m.photo_path
from public.attendance a
join public.members m on m.id = a.member_id;

create or replace view public.audit_v with (security_invoker = true) as
select l.id, l.gym_id, l.actor_id, l.table_name, l.record_id, l.action, l.old_data, l.new_data, l.created_at,
       pr.full_name as actor_name, pr.email as actor_email
from public.audit_logs l
left join public.profiles pr on pr.id = l.actor_id;

-- Owner only: totals for a date range (gym-local dates), plus today and this month.
create or replace function public.collections_summary(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid := public.current_gym_id(); v_tz text; v_today date; v_ms date; r jsonb;
begin
  if v_gym is null then raise exception 'not_authorized'; end if;
  if not public.is_owner() then raise exception 'owner_only'; end if;
  select timezone into v_tz from public.gyms where id = v_gym;
  v_today := public.gym_today(v_gym); v_ms := date_trunc('month', v_today)::date;
  select jsonb_build_object(
    'today_net_paise',  coalesce(sum(case when (occurred_at at time zone v_tz)::date = v_today then (case when kind='payment' then amount_paise else -amount_paise end) end),0),
    'month_net_paise',  coalesce(sum(case when (occurred_at at time zone v_tz)::date >= v_ms then (case when kind='payment' then amount_paise else -amount_paise end) end),0),
    'range_net_paise',  coalesce(sum(case when (occurred_at at time zone v_tz)::date between p_from and p_to then (case when kind='payment' then amount_paise else -amount_paise end) end),0),
    'range_collected_paise', coalesce(sum(case when kind='payment' and (occurred_at at time zone v_tz)::date between p_from and p_to then amount_paise end),0),
    'range_refunded_paise',  coalesce(sum(case when kind='refund' and (occurred_at at time zone v_tz)::date between p_from and p_to then amount_paise end),0),
    'range_reversed_paise',  coalesce(sum(case when kind='reversal' and (occurred_at at time zone v_tz)::date between p_from and p_to then amount_paise end),0),
    'range_payment_count',   count(*) filter (where kind='payment' and (occurred_at at time zone v_tz)::date between p_from and p_to),
    'by_method', coalesce((select jsonb_object_agg(method, net) from (
        select method, sum(case when kind='payment' then amount_paise else -amount_paise end) net
        from public.payments where gym_id = v_gym and (occurred_at at time zone v_tz)::date between p_from and p_to group by method) x), '{}'::jsonb)
  ) into r from public.payments where gym_id = v_gym;
  return r;
end $$;

grant select on public.payments_v, public.attendance_v, public.audit_v to authenticated;
revoke all on function public.collections_summary(date, date) from public, anon;
grant execute on function public.collections_summary(date, date) to authenticated;
