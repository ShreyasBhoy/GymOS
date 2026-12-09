-- =====================================================================
-- Membership dates, statuses, overlap rule, attendance rule
-- =====================================================================
select tests.as_admin() \g /dev/null
do $$
begin
  perform tests.ok(public.compute_end_date('2026-01-01', 1, 'month') = '2026-01-31', '1 month from 1 Jan ends 31 Jan');
  perform tests.ok(public.compute_end_date('2026-01-31', 1, 'month') = '2026-02-27', '1 month from 31 Jan: Feb 28 minus 1 day');
  perform tests.ok(public.compute_end_date('2026-01-15', 3, 'month') = '2026-04-14', '3 months from 15 Jan ends 14 Apr');
  perform tests.ok(public.compute_end_date('2024-02-29', 12, 'month') = '2025-02-27', 'leap-day start, 12 months');
  perform tests.ok(public.compute_end_date('2026-12-15', 1, 'month') = '2027-01-14', 'month rule crosses year end');
  perform tests.ok(public.compute_end_date('2026-01-01', 30, 'day') = '2026-01-30', '30 days from 1 Jan ends 30 Jan (inclusive)');
  perform tests.ok(public.fy_label('2026-03-31') = '2025-26' and public.fy_label('2026-04-01') = '2026-27', 'financial year changes on 1 April');
end $$;

select tests.as_user('staffA') \g /dev/null
do $$
declare t date := public.gym_today(tests.uid('gymA')); r public.memberships; r2 public.memberships; l record;
begin
  -- first membership: joining fee charged, starts today
  r := public.assign_membership(tests.uid('mA1'), tests.uid('planMonth'));
  perform tests.set('shipA1', r.id::text);
  perform tests.ok(r.start_date = t and r.end_date = public.compute_end_date(t, 1, 'month'), 'default start is today; expiry computed by the database');
  perform tests.ok(r.total_due_paise = 170000 and r.joining_fee_paise = 20000, 'first membership = price + joining fee (1500 + 200 rupees)');

  -- renewal: starts the day after, no joining fee, linked to the previous one
  r2 := public.assign_membership(tests.uid('mA1'), tests.uid('planMonth'));
  perform tests.set('shipA1b', r2.id::text);
  perform tests.ok(r2.start_date = r.end_date + 1 and r2.joining_fee_paise = 0 and r2.renewed_from = r.id, 'renewal starts the day after expiry, no joining fee');

  perform tests.throws($q$ select public.assign_membership(tests.uid('mA1'), tests.uid('planMonth'), current_date) $q$, 'overlapping_membership', 'overlapping memberships are refused');
  perform tests.throws($q$ select public.assign_membership(tests.uid('mA1'), tests.uid('planRetired')) $q$, 'plan_inactive', 'retired plans cannot be assigned');

  -- price snapshot: later price changes do not rewrite history (owner changes price below)
  -- status fixtures
  perform tests.set('shipA2', (public.assign_membership(tests.uid('mA2'), tests.uid('planMonth'), t - 40)).id::text);   -- ended ~10 days ago
  perform tests.set('shipA3', (public.assign_membership(tests.uid('mA3'), tests.uid('planMonth'), t - 40)).id::text);   -- ended ~10 days ago
  perform tests.set('shipA4', (public.assign_membership(tests.uid('mA4'), tests.uid('plan30d'),   t - 25)).id::text);   -- ends in 4 days
  perform tests.set('shipA5', (public.assign_membership(tests.uid('mA5'), tests.uid('planMonth'), t + 5)).id::text);    -- starts in 5 days
end $$;

do $$
declare s text;
begin
  perform tests.ok((select membership_status from public.member_list_v where id = tests.uid('mA1')) = 'active',        'status: active');
  perform tests.ok((select membership_status from public.member_list_v where id = tests.uid('mA2')) = 'expired',       'status: expired');
  perform tests.ok((select membership_status from public.member_list_v where id = tests.uid('mA4')) = 'expiring_soon', 'status: expiring soon (within 7 days)');
  perform tests.ok((select days_left from public.member_list_v where id = tests.uid('mA4')) = 4,                       'days left is calculated');
  perform tests.ok((select membership_status from public.member_list_v where id = tests.uid('mA5')) = 'upcoming',      'status: upcoming');
  perform tests.ok((select membership_status from public.member_list_v where id = tests.uid('mA6')) = 'none',          'status: none for a member without a membership');
end $$;

-- ---------------------- attendance rules -----------------------------
do $$
begin
  perform tests.ok((public.check_in(tests.uid('mA1'))).method = 'manual', 'staff can check in a member with a valid membership');
  perform tests.throws($q$ select public.check_in(tests.uid('mA1')) $q$, 'already_checked_in', 'only one check-in per member per day');
  perform tests.ok((public.check_in(tests.uid('mA4'))).member_id = tests.uid('mA4'), 'expiring-soon members can check in');
  perform tests.throws($q$ select public.check_in(tests.uid('mA2')) $q$, 'membership_expired', 'expired members cannot check in');
  perform tests.throws($q$ select public.check_in(tests.uid('mA6')) $q$, 'membership_expired', 'members with no membership cannot check in');
  perform tests.throws($q$ select public.check_in(tests.uid('mA5')) $q$, 'membership_expired', 'memberships that have not started cannot check in');
  perform tests.throws($q$ select public.check_in(tests.uid('mA2'), true, 'owner said ok') $q$, 'owner_only', 'staff cannot override an expired membership');
end $$;

select tests.as_user('ownerA') \g /dev/null
do $$
declare a public.attendance;
begin
  perform tests.throws($q$ select public.check_in(tests.uid('mA2'), true, '') $q$, 'reason_required', 'override needs a reason');
  a := public.check_in(tests.uid('mA2'), true, 'Paid cash, will be recorded tomorrow');
  perform tests.ok(a.override and a.override_reason is not null, 'owner override is recorded with its reason');

  -- grace period
  update public.gym_settings set grace_days = 15;
  perform tests.ok((select membership_status from public.member_list_v where id = tests.uid('mA3')) = 'grace', 'status: grace when within the grace period');
end $$;
select tests.as_user('staffA') \g /dev/null
do $$ begin
  perform tests.ok((public.check_in(tests.uid('mA3'))).override = false, 'grace-period members can check in normally');
end $$;
select tests.as_user('ownerA') \g /dev/null
do $$
declare v_old date;
begin
  update public.gym_settings set grace_days = 0;
  perform tests.ok((select membership_status from public.member_list_v where id = tests.uid('mA3')) = 'expired', 'status returns to expired when grace is 0');
  update public.members set status = 'inactive' where id = tests.uid('mA5');
  perform tests.throws($q$ select public.check_in(tests.uid('mA5')) $q$, 'member_inactive', 'inactive members cannot check in');
  perform tests.throws($q$ select public.assign_membership(tests.uid('mA5'), tests.uid('planMonth'), current_date + 60) $q$, 'member_inactive', 'inactive members cannot get memberships');
  update public.members set status = 'active' where id = tests.uid('mA5');

  -- owner-only adjustments
  perform tests.throws($q$ select public.adjust_membership_end(tests.uid('shipA4'), current_date + 30, '') $q$, 'reason_required', 'adjusting needs a reason');
  select end_date into v_old from public.memberships where id = tests.uid('shipA4');
  perform tests.ok((public.adjust_membership_end(tests.uid('shipA4'), v_old + 10, 'Gym closed for repairs')).end_date = v_old + 10, 'owner can extend a membership');
  perform tests.ok((select membership_status from public.member_list_v where id = tests.uid('mA4')) = 'active', 'extended membership is no longer "expiring soon"');
  perform tests.throws($q$ select public.adjust_membership_end(tests.uid('shipA1'), (select end_date + 5 from public.memberships where id = tests.uid('shipA1')), 'test') $q$,
                       'overlapping_membership', 'extending into the next membership is refused');
  perform tests.throws($q$ select public.adjust_membership_end(tests.uid('shipA4'), date '2000-01-01', 'bad date') $q$, 'invalid_input', 'end date cannot be before start');
end $$;
select tests.as_user('staffA') \g /dev/null
do $$ begin
  perform tests.throws($q$ select public.adjust_membership_end(tests.uid('shipA4'), current_date + 90, 'staff try') $q$, 'owner_only', 'staff cannot adjust memberships');
end $$;

-- the database itself also refuses duplicate check-ins (not just the function)
select tests.as_admin() \g /dev/null
do $$ begin
  perform tests.throws($q$ insert into public.attendance (gym_id, member_id, check_in_date)
     select gym_id, member_id, check_in_date from public.attendance limit 1 $q$, 'attendance_one_per_day_uq', 'unique index blocks duplicate check-ins');
end $$;
