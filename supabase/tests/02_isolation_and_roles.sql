-- =====================================================================
-- Cross-gym isolation + Owner vs Staff permission tests
-- =====================================================================
select tests.as_user('ownerB') \g /dev/null
do $$
declare p uuid; m uuid; ms uuid;
begin
  insert into public.membership_plans (name, duration_value, duration_unit, price_paise) values ('B Monthly', 1, 'month', 99900) returning id into p;
  perform tests.set('planB', p::text);
  insert into public.members (full_name, phone, consent_at, consent_version) values ('Bella Brown', '9123456780', now(), '1.0') returning id into m;
  perform tests.set('mB1', m::text);
  perform tests.ok((select member_code from public.members where id = m) = 'GYM-0001', 'gym B member numbering starts at GYM-0001');
  select id into ms from public.assign_membership(m, p);
  perform tests.set('shipB', ms::text);
end $$;

select tests.as_user('ownerA') \g /dev/null
do $$
declare p uuid; m uuid; i int; names text[] := array['Aarav Shah','Bhavna Rao','Chirag Patel','Divya Nair','Esha Verma'];
begin
  insert into public.membership_plans (name, duration_value, duration_unit, price_paise, joining_fee_paise, sort_order)
    values ('Monthly', 1, 'month', 150000, 20000, 1) returning id into p;           perform tests.set('planMonth', p::text);
  insert into public.membership_plans (name, duration_value, duration_unit, price_paise, sort_order)
    values ('Quarterly', 3, 'month', 400000, 2) returning id into p;                perform tests.set('planQuarter', p::text);
  insert into public.membership_plans (name, duration_value, duration_unit, price_paise, is_active)
    values ('Retired', 1, 'month', 100000, false) returning id into p;              perform tests.set('planRetired', p::text);
  insert into public.membership_plans (name, duration_value, duration_unit, price_paise, sort_order)
    values ('30 Day Pass', 30, 'day', 100000, 3) returning id into p;               perform tests.set('plan30d', p::text);

  for i in 1..5 loop
    insert into public.members (full_name, phone, consent_at, consent_version)
    values (names[i], '98000000' || lpad(i::text, 2, '0'), now(), '1.0') returning id into m;
    perform tests.set('mA' || i, m::text);
  end loop;
  perform tests.ok((select string_agg(member_code, ',' order by member_code) from public.members) = 'GYM-0001,GYM-0002,GYM-0003,GYM-0004,GYM-0005',
                   'member codes are sequential per gym');
end $$;

-- ---------------------- isolation: owner A ----------------------------
do $$
begin
  perform tests.ok((select count(*) from public.members) = 5,                         'owner A sees only own 5 members');
  perform tests.ok((select count(*) from public.members where gym_id = tests.uid('gymB')) = 0, 'owner A sees 0 members of gym B');
  perform tests.ok((select count(*) from public.membership_plans where gym_id = tests.uid('gymB')) = 0, 'owner A sees 0 plans of gym B');
  perform tests.ok((select count(*) from public.memberships where gym_id = tests.uid('gymB')) = 0,      'owner A sees 0 memberships of gym B');
  perform tests.ok((select count(*) from public.gyms) = 1,                            'owner A sees only own gym row');
  perform tests.ok((select count(*) from public.gym_settings where gym_id <> tests.uid('gymA')) = 0,    'owner A cannot read gym B settings');
  perform tests.ok((select count(*) from public.website_content where gym_id <> tests.uid('gymA')) = 0, 'owner A cannot read gym B website content');
  perform tests.ok((select count(*) from public.gym_users where gym_id <> tests.uid('gymA')) = 0,       'owner A cannot see gym B team');
  perform tests.ok((select count(*) from public.profiles where id in (tests.uid('ownerB'), tests.uid('staffB'))) = 0, 'owner A cannot read gym B profiles');
  perform tests.ok((select count(*) from public.audit_logs where gym_id <> tests.uid('gymA')) = 0,      'owner A cannot read gym B audit log');
  perform tests.ok((select count(*) from public.member_list_v where gym_id <> tests.uid('gymA')) = 0,   'member_list_v is isolated');
  perform tests.ok((select count(*) from public.membership_summary_v where gym_id <> tests.uid('gymA')) = 0, 'membership_summary_v is isolated');

  perform tests.throws($q$ insert into public.members (gym_id, full_name, phone, consent_at, consent_version)
                          values (tests.uid('gymB'), 'Evil', '9000000000', now(), '1') $q$,
                       'row-level security', 'cannot insert a member into gym B');
  perform tests.throws($q$ insert into public.membership_plans (gym_id, name, duration_value, duration_unit, price_paise)
                          values (tests.uid('gymB'), 'Evil plan', 1, 'month', 1) $q$,
                       'row-level security', 'cannot insert a plan into gym B');
  perform tests.ok(tests.affected($q$ update public.members set full_name = 'Hacked' where id = tests.uid('mB1') $q$) = 0,
                   'cannot update a gym B member');
  perform tests.ok(tests.affected($q$ update public.gym_settings set tagline = 'hacked' where gym_id = tests.uid('gymB') $q$) = 0,
                   'cannot update gym B settings');
  perform tests.throws($q$ select public.assign_membership(tests.uid('mB1'), tests.uid('planMonth')) $q$, 'member_not_found', 'cannot assign a plan to a gym B member');
  perform tests.throws($q$ select public.assign_membership(tests.uid('mA1'), tests.uid('planB')) $q$,    'plan_not_found',   'cannot use a gym B plan');
  perform tests.throws($q$ select public.check_in(tests.uid('mB1')) $q$,                                  'member_not_found', 'cannot check in a gym B member');
  perform tests.throws($q$ select public.record_payment(tests.uid('shipB'), 1000, 'cash', gen_random_uuid()) $q$, 'membership_not_found', 'cannot pay a gym B membership');
end $$;

-- ---------------------- isolation: owner B (mirror) -------------------
select tests.as_user('ownerB') \g /dev/null
do $$
begin
  perform tests.ok((select count(*) from public.members) = 1,          'owner B sees only own 1 member');
  perform tests.ok((select count(*) from public.membership_plans) = 1, 'owner B sees only own plan');
  perform tests.throws($q$ select public.assign_membership(tests.uid('mA1'), tests.uid('planB')) $q$, 'member_not_found', 'B cannot assign to a gym A member');
end $$;

-- ---------------------- anonymous visitor -----------------------------
select tests.as_anon() \g /dev/null
do $$
begin
  perform tests.throws($q$ select count(*) from public.members $q$,        'permission denied', 'anon cannot read members');
  perform tests.throws($q$ select count(*) from public.payments $q$,       'permission denied', 'anon cannot read payments');
  perform tests.throws($q$ select count(*) from public.enquiries $q$,      'permission denied', 'anon cannot read enquiries');
  perform tests.throws($q$ select count(*) from public.gym_settings $q$,   'permission denied', 'anon cannot read settings directly');
  perform tests.throws($q$ select public.record_payment(gen_random_uuid(), 1, 'cash', gen_random_uuid()) $q$, 'permission denied', 'anon cannot call record_payment');
  perform tests.throws($q$ select public.dashboard_stats() $q$,            'permission denied', 'anon cannot call dashboard_stats');
  perform tests.throws($q$ select public.admin_create_gym('x','xx',gen_random_uuid()) $q$, 'permission denied', 'anon cannot onboard a gym');
end $$;

-- ---------------------- owner vs staff matrix -------------------------
select tests.as_user('staffA') \g /dev/null
do $$
declare m uuid;
begin
  -- allowed
  insert into public.members (full_name, phone, consent_at, consent_version) values ('Farhan Ali', '9000000006', now(), '1.0') returning id into m;
  perform tests.set('mA6', m::text);
  perform tests.ok((select member_code from public.members where id = m) = 'GYM-0006', 'staff can register a member (GYM-0006)');
  perform tests.ok(tests.affected($q$ update public.members set address = 'Mumbai' where id = tests.uid('mA6') $q$) = 1, 'staff can edit member details');
  perform tests.ok((select count(*) from public.membership_plans) = 4, 'staff can read plans');
  perform tests.ok((select count(*) from public.gym_settings) = 1, 'staff can read settings (needed for receipts)');

  -- forbidden
  perform tests.throws($q$ insert into public.membership_plans (name, duration_value, duration_unit, price_paise) values ('Hax',1,'month',1) $q$, 'row-level security', 'staff cannot create plans');
  perform tests.ok(tests.affected($q$ update public.membership_plans set price_paise = 1 where id = tests.uid('planMonth') $q$) = 0, 'staff cannot change plan prices');
  perform tests.ok(tests.affected($q$ delete from public.membership_plans where id = tests.uid('planRetired') $q$) = 0, 'staff cannot delete plans');
  perform tests.ok(tests.affected($q$ update public.gym_settings set tagline = 'x' where gym_id = tests.uid('gymA') $q$) = 0, 'staff cannot change gym settings');
  perform tests.ok(tests.affected($q$ update public.gyms set name = 'X' where id = tests.uid('gymA') $q$) = 0, 'staff cannot rename the gym');
  perform tests.ok(tests.affected($q$ update public.gym_users set active = false where user_id = tests.uid('ownerA') $q$) = 0, 'staff cannot manage other staff');
  perform tests.ok((select count(*) from public.gym_users) = 1, 'staff sees only own team row');
  perform tests.ok((select count(*) from public.audit_logs) = 0, 'staff cannot read the audit log');
  perform tests.throws($q$ update public.members set status = 'inactive' where id = tests.uid('mA6') $q$, 'owner_only', 'staff cannot deactivate members');
  perform tests.throws($q$ select public.assign_membership(tests.uid('mA6'), tests.uid('planMonth'), null, true) $q$, 'owner_only', 'staff cannot waive the joining fee');
  perform tests.throws($q$ insert into public.payments (member_id, membership_id, amount_paise, method, receipt_number, idempotency_key) values (gen_random_uuid(), gen_random_uuid(), 1, 'cash', 'X', gen_random_uuid()) $q$, 'permission denied', 'staff cannot insert payments directly');
  perform tests.throws($q$ insert into public.memberships (member_id, plan_name, start_date, end_date, price_paise) values (gen_random_uuid(), 'x', current_date, current_date, 1) $q$, 'permission denied', 'staff cannot insert memberships directly');
  perform tests.throws($q$ insert into public.attendance (member_id, check_in_date) values (gen_random_uuid(), current_date) $q$, 'permission denied', 'staff cannot insert attendance directly');
  perform tests.throws($q$ update public.payments set amount_paise = 1 $q$, 'permission denied', 'staff cannot edit payments');
  perform tests.throws($q$ delete from public.payments $q$, 'permission denied', 'staff cannot delete payments');
  perform tests.throws($q$ select count(*) from public.gym_counters $q$, 'permission denied', 'nobody can read counters directly');
end $$;

select tests.as_user('ownerA') \g /dev/null
do $$
begin
  perform tests.ok(tests.affected($q$ update public.members set status = 'inactive' where id = tests.uid('mA5') $q$) = 1, 'owner can deactivate a member');
  perform tests.ok(tests.affected($q$ update public.members set status = 'active' where id = tests.uid('mA5') $q$) = 1, 'owner can reactivate a member');
  perform tests.ok((select count(*) from public.audit_logs) > 0, 'owner can read the audit log');
  perform tests.throws($q$ update public.members set member_code = 'HACK-1' where id = tests.uid('mA1') $q$, 'immutable_field', 'member code cannot be changed');
  perform tests.throws($q$ insert into public.members (full_name, phone, consent_version) values ('No Consent','9000000099','1.0') $q$, 'consent_at', 'consent is required to register a member');
  perform tests.throws($q$ insert into public.members (full_name, phone, consent_at, consent_version) values ('Bad Phone','abc', now(), '1.0') $q$, 'members_phone_check', 'phone number is validated');
  perform tests.throws($q$ update public.gym_users set role = 'owner' where user_id = tests.uid('staffA') $q$, 'permission denied', 'nobody can change roles from the browser');
  perform tests.throws($q$ update public.gym_users set active = false where user_id = tests.uid('ownerA') $q$, 'cannot_deactivate_self', 'owner cannot deactivate themselves');
  perform tests.throws($q$ update public.gym_settings set gst_enabled = true $q$, 'gst_needs_gstin', 'GST cannot be enabled without a GSTIN');
end $$;
