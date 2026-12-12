-- =====================================================================
-- Public website, enquiries, team rules, suspended gyms, storage, dashboard
-- =====================================================================
select tests.as_anon() \g /dev/null
do $$
declare r jsonb;
begin
  r := public.get_public_site('IronPulse');
  perform tests.ok(r->'gym'->>'name' = 'Iron Pulse', 'public site loads by slug (case-insensitive)');
  perform tests.ok(jsonb_array_length(r->'plans') = 3, 'public site lists exactly the 3 active plans from the database (retired plan hidden)');
  perform tests.ok(r->'plans'->0->>'name' = 'Monthly' and (r->'plans'->0->>'price_paise')::bigint = 150000, 'plan prices come from the plans table');
  perform tests.ok(not (r->'settings' ? 'upi_id') and not (r->'settings' ? 'gstin') and not (r ? 'members'), 'public site exposes no private fields');
  perform tests.ok(jsonb_array_length(r->'content') = 2, 'public site shows the editable content blocks');
  perform tests.ok(public.get_public_site('does-not-exist') is null, 'unknown gym returns nothing');

  perform tests.ok(public.submit_enquiry('ironpulse', 'Ravi Kumar', '98 7654-3210', 'ravi@example.com', 'Timings?', null, null), 'visitor can submit an enquiry');
  perform tests.ok(public.submit_enquiry('ironpulse', 'Bot', '9999999999', null, null, null, 'http://spam'), 'honeypot: bots get a fake success');
  perform tests.throws($q$ select public.submit_enquiry('ironpulse', 'X', '12', null, null) $q$, 'invalid_input', 'invalid enquiry refused');
  perform tests.throws($q$ select public.submit_enquiry('nope', 'Ravi Kumar', '9876543210') $q$, 'gym_not_found', 'enquiry for unknown gym refused');
  perform public.submit_enquiry('ironpulse', 'Spam One', '9811111111');
  perform public.submit_enquiry('ironpulse', 'Spam One', '9811111111');
  perform public.submit_enquiry('ironpulse', 'Spam One', '9811111111');
  perform tests.throws($q$ select public.submit_enquiry('ironpulse', 'Spam One', '9811111111') $q$, 'rate_limited', 'repeat enquiries from one number are rate limited');
end $$;

select tests.as_admin() \g /dev/null
do $$ begin
  perform tests.ok((select count(*) from public.enquiries where name = 'Bot') = 0, 'honeypot enquiry was not stored');
  perform tests.ok((select phone from public.enquiries where name = 'Ravi Kumar') = '9876543210', 'phone number is cleaned before saving');
end $$;

select tests.as_user('ownerA') \g /dev/null
do $$
begin
  perform tests.ok((select count(*) from public.enquiries) = 4, 'owner A sees the 4 stored enquiries');
  update public.membership_plans set show_on_website = false where id = tests.uid('planQuarter');
  update public.website_content set is_visible = false where section = 'about';
end $$;
select tests.as_anon() \g /dev/null
do $$
declare r jsonb := public.get_public_site('ironpulse');
begin
  perform tests.ok(jsonb_array_length(r->'plans') = 2 and jsonb_array_length(r->'content') = 1, 'owner can hide plans and sections from the public site');
end $$;
select tests.as_user('ownerB') \g /dev/null
do $$ begin
  perform tests.ok((select count(*) from public.enquiries) = 0, 'owner B cannot see gym A enquiries');
end $$;
select tests.as_user('staffA') \g /dev/null
do $$ begin
  perform tests.ok(tests.affected($q$ update public.enquiries set status = 'contacted', notes = 'Called' where name = 'Ravi Kumar' $q$) = 1, 'staff can follow up an enquiry');
  perform tests.throws($q$ update public.enquiries set name = 'Changed' $q$, 'permission denied', 'enquiry details cannot be edited');
  perform tests.throws($q$ insert into public.enquiries (gym_id, name, phone) values (tests.uid('gymA'), 'Direct', '9000000000') $q$, 'permission denied', 'enquiries cannot be inserted directly');
end $$;

-- ---------------------- hardened enquiry validation ------------------

select tests.as_anon() \g /dev/null
do $$ begin

  -- Invalid input must be rejected.
  perform tests.throws($q$
    select public.submit_enquiry('ironpulse', 'X', '9700000001')
  $q$, 'invalid_input', 'enquiry rejects names below 2 characters');

  perform tests.throws($q$
    select public.submit_enquiry('ironpulse', repeat('X', 101), '9700000002')
  $q$, 'invalid_input', 'enquiry rejects names above 100 characters');

  perform tests.throws($q$
    select public.submit_enquiry(
      'ironpulse', 'Invalid Email', '9700000003', 'invalid-email'
    )
  $q$, 'invalid_input', 'enquiry rejects invalid email format');

  perform tests.throws($q$
    select public.submit_enquiry(
      'ironpulse', 'Long Email', '9700000004',
      repeat('a', 243) || '@example.com'
    )
  $q$, 'invalid_input', 'enquiry rejects email above 254 characters');

  perform tests.throws($q$
    select public.submit_enquiry(
      'ironpulse', 'Long Message', '9700000005',
      null, repeat('x', 1001)
    )
  $q$, 'invalid_input', 'enquiry rejects messages above 1000 characters');

  -- Valid boundary values.
  perform tests.ok(
    public.submit_enquiry(
      'ironpulse', repeat('N', 100), '9700000006'
    ),
    'enquiry accepts exactly 100 name characters'
  );

  perform tests.ok(
    public.submit_enquiry(
      'ironpulse', 'Maximum Email', '9700000007',
      repeat('a', 242) || '@example.com'
    ),
    'enquiry accepts exactly 254 email characters'
  );

  perform tests.ok(
    public.submit_enquiry(
      'ironpulse', 'Empty Email', '9700000008', '   '
    ),
    'enquiry accepts an empty optional email'
  );

  perform tests.ok(
    public.submit_enquiry(
      'ironpulse', 'Formatted Phone', '+91 (97000).00009'
    ),
    'enquiry accepts formatted phone numbers'
  );

  -- Membership plan restrictions.
  perform tests.ok(
    public.submit_enquiry(
      'ironpulse', 'Public Plan Lead', '9700000010',
      null, null, tests.uid('planMonth')
    ),
    'enquiry accepts an active public plan'
  );

  perform tests.ok(
    public.submit_enquiry(
      'ironpulse', 'Hidden Plan Lead', '9700000011',
      null, null, tests.uid('planQuarter')
    ),
    'enquiry preserves lead when plan is hidden'
  );

  perform tests.ok(
    public.submit_enquiry(
      'ironpulse', 'Inactive Plan Lead', '9700000012',
      null, null, tests.uid('planRetired')
    ),
    'enquiry preserves lead when plan is inactive'
  );

  perform tests.ok(
    public.submit_enquiry(
      'ironpulse', 'Cross Gym Plan Lead', '9700000013',
      null, null, tests.uid('planB')
    ),
    'enquiry preserves lead with cross-gym plan input'
  );

  perform tests.ok(
    public.submit_enquiry(
      'ironpulse', 'Unknown Plan Lead', '9700000014',
      null, null, gen_random_uuid()
    ),
    'enquiry preserves lead when plan does not exist'
  );

end $$;

-- Verify actual stored values.
select tests.as_admin() \g /dev/null
do $$ begin

  perform tests.ok(
    not exists (
      select 1 from public.enquiries
      where phone in (
        '9700000001', '9700000002', '9700000003',
        '9700000004', '9700000005'
      )
    ),
    'rejected enquiries are not stored'
  );

  perform tests.ok(
    exists (
      select 1 from public.enquiries
      where phone = '9700000006'
        and char_length(name) = 100
    ),
    'maximum length name is stored correctly'
  );

  perform tests.ok(
    exists (
      select 1 from public.enquiries
      where phone = '9700000007'
        and char_length(email) = 254
    ),
    'maximum length email is stored correctly'
  );

  perform tests.ok(
    exists (
      select 1 from public.enquiries
      where phone = '9700000008'
        and email is null
    ),
    'empty email is stored as null'
  );

  perform tests.ok(
    exists (
      select 1 from public.enquiries
      where name = 'Formatted Phone'
        and phone = '+919700000009'
    ),
    'formatted phone is normalized before storage'
  );

  perform tests.ok(
    exists (
      select 1 from public.enquiries
      where phone = '9700000010'
        and gym_id = tests.uid('gymA')
        and interested_plan_id = tests.uid('planMonth')
    ),
    'active public plan is associated correctly'
  );

  perform tests.ok(
    exists (
      select 1 from public.enquiries
      where phone = '9700000011'
        and gym_id = tests.uid('gymA')
        and interested_plan_id is null
    ),
    'hidden plan is not associated'
  );

  perform tests.ok(
    exists (
      select 1 from public.enquiries
      where phone = '9700000012'
        and gym_id = tests.uid('gymA')
        and interested_plan_id is null
    ),
    'inactive plan is not associated'
  );

  perform tests.ok(
    exists (
      select 1 from public.enquiries
      where phone = '9700000013'
        and gym_id = tests.uid('gymA')
        and interested_plan_id is null
    ),
    'cross-gym plan is not associated'
  );

  perform tests.ok(
    exists (
      select 1 from public.enquiries
      where phone = '9700000014'
        and gym_id = tests.uid('gymA')
        and interested_plan_id is null
    ),
    'nonexistent plan is not associated'
  );

end $$;


-- ---------------------- team rules ------------------------------------
select tests.as_user('ownerA') \g /dev/null
do $$ begin
  perform tests.ok(tests.affected($q$ update public.gym_users set active = false where user_id = tests.uid('staffA') $q$) = 1, 'owner can deactivate a staff member');
end $$;
select tests.as_user('staffA') \g /dev/null
do $$ begin
  perform tests.ok((select count(*) from public.members) = 0, 'a deactivated staff member sees no data at all');
  perform tests.throws($q$ select public.check_in(tests.uid('mA1')) $q$, 'not_authorized', 'a deactivated staff member cannot call functions');
  perform tests.throws($q$ select public.dashboard_stats() $q$, 'not_authorized', 'a deactivated staff member gets no dashboard');
end $$;
select tests.as_user('ownerA') \g /dev/null
do $$ begin
  update public.gym_users set active = true where user_id = tests.uid('staffA');
end $$;
select tests.as_user('staffA') \g /dev/null
do $$ begin
  perform tests.ok((select count(*) from public.members) = 6, 'reactivated staff member has access again');
end $$;
select tests.as_admin() \g /dev/null
do $$ begin
  perform tests.throws($q$ update public.gym_users set active = false where gym_id = tests.uid('gymB') and role = 'owner' $q$, 'last_owner', 'the last owner of a gym cannot be deactivated');
end $$;

-- ---------------------- privacy contact -------------------------------

select tests.as_user('ownerA') \g /dev/null
do $$ begin
  perform tests.ok(
    tests.affected($q$
      update public.gym_settings
      set support_contact = 'Internal staff support',
          privacy_contact = 'privacy@ironpulse.example'
      where gym_id = tests.uid('gymA')
    $q$) = 1,
    'owner can configure public privacy contact'
  );

  perform tests.throws($q$
    update public.gym_settings
    set privacy_contact = repeat('x', 121)
    where gym_id = tests.uid('gymA')
  $q$, 'gym_settings_privacy_contact_length',
    'privacy contact exceeding 120 characters is rejected');

  perform tests.ok(
    tests.affected($q$
      update public.gym_settings
      set privacy_contact = 'Unauthorized change'
      where gym_id = tests.uid('gymB')
    $q$) = 0,
    'owner cannot change another gym privacy contact'
  );
end $$;

select tests.as_user('staffA') \g /dev/null
do $$ begin
  perform tests.ok(
    tests.affected($q$
      update public.gym_settings
      set privacy_contact = 'Unauthorized staff change'
      where gym_id = tests.uid('gymA')
    $q$) = 0,
    'staff cannot modify public privacy contact'
  );
end $$;

select tests.as_anon() \g /dev/null
do $$
declare r jsonb := public.get_public_site('ironpulse');
begin
  perform tests.ok(
    not (r->'settings' ? 'support_contact'),
    'internal support contact is absent from public response'
  );

  perform tests.ok(
    r->'settings'->>'privacy_contact' = 'privacy@ironpulse.example',
    'public site returns the configured privacy contact'
  );

  perform tests.throws($q$
    update public.gym_settings
    set privacy_contact = 'Anonymous change'
  $q$, 'permission denied',
    'anonymous visitors cannot modify privacy contact');

  perform tests.ok(
    public.get_public_site('beastmode')->'settings'->>'privacy_contact' is null,
    'gym A privacy contact does not leak into gym B'
  );
end $$;

select tests.as_user('ownerA') \g /dev/null
do $$ begin
  perform tests.ok(
    tests.affected($q$
      update public.gym_settings
      set privacy_contact = null
      where gym_id = tests.uid('gymA')
    $q$) = 1,
    'owner can clear optional privacy contact'
  );
end $$;

select tests.as_anon() \g /dev/null
do $$
declare r jsonb := public.get_public_site('ironpulse');
begin
  perform tests.ok(
    (r->'settings' ? 'privacy_contact')
    and r->'settings'->'privacy_contact' = 'null'::jsonb,
    'unconfigured privacy contact is returned as null'
  );
end $$;

-- ---------------------- suspended gym ---------------------------------
select tests.as_admin() \g /dev/null
update public.gyms set status = 'suspended' where id = (select tests.uid('gymB'));
select tests.as_user('ownerB') \g /dev/null
do $$ begin
  perform tests.ok((select count(*) from public.members) = 0, 'suspended gym: owner sees no data');
  perform tests.throws($q$ select public.check_in(tests.uid('mB1')) $q$, 'not_authorized', 'suspended gym: functions refuse');
end $$;
select tests.as_anon() \g /dev/null
do $$ begin
  perform tests.ok(public.get_public_site('beastmode') is null, 'suspended gym: public site disappears');
end $$;
select tests.as_admin() \g /dev/null
update public.gyms set status = 'active' where id = (select tests.uid('gymB'));

-- ---------------------- storage ---------------------------------------
select tests.as_user('ownerA') \g /dev/null
do $$ begin
  insert into storage.objects (bucket_id, name) values ('gym-public', tests.get('gymA') || '/logo.png');
  perform tests.ok(true, 'owner can upload a logo to own folder');
  perform tests.throws($q$ insert into storage.objects (bucket_id, name) values ('gym-public', tests.get('gymB') || '/logo.png') $q$, 'row-level security', 'owner cannot upload into another gym''s folder');
end $$;
select tests.as_user('staffA') \g /dev/null
do $$ begin
  perform tests.throws($q$ insert into storage.objects (bucket_id, name) values ('gym-public', tests.get('gymA') || '/hack.png') $q$, 'row-level security', 'staff cannot change public website files');
  insert into storage.objects (bucket_id, name) values ('member-photos', tests.get('gymA') || '/m1.jpg');
  perform tests.ok(true, 'staff can upload a member photo to own gym folder');
  perform tests.throws($q$ insert into storage.objects (bucket_id, name) values ('member-photos', tests.get('gymB') || '/m1.jpg') $q$, 'row-level security', 'staff cannot upload member photos into another gym');
  perform tests.ok(tests.affected($q$ delete from storage.objects where bucket_id = 'member-photos' $q$) = 0, 'staff cannot delete member photos');
end $$;
select tests.as_user('ownerB') \g /dev/null
do $$ begin
  perform tests.ok((select count(*) from storage.objects where bucket_id = 'member-photos') = 0, 'gym B cannot see gym A member photos');
end $$;
select tests.as_anon() \g /dev/null
do $$ begin
  perform tests.throws($q$ select count(*) from storage.objects $q$, 'permission denied', 'anonymous users cannot list private files');
end $$;

-- ---------------------- dashboard matches the real data ---------------
select tests.as_user('ownerA') \g /dev/null
do $$
declare d jsonb := public.dashboard_stats();
begin
  perform tests.ok((d->>'total_members')::int = (select count(*) from public.members), 'dashboard: total members');
  perform tests.ok((d->>'expired_memberships')::int = (select count(*) from public.member_list_v where status = 'active' and membership_status = 'expired'), 'dashboard: expired memberships');
  perform tests.ok((d->>'today_attendance')::int = (select count(*) from public.attendance where check_in_date = public.gym_today(tests.uid('gymA'))), 'dashboard: today''s attendance');
  perform tests.ok((d->>'pending_paise')::bigint = (select sum(pending_paise) from public.membership_summary_v), 'dashboard: pending payments');
  perform tests.ok(jsonb_array_length(d->'attendance_series') = 14, 'dashboard: 14-day attendance series');
  perform tests.ok(jsonb_array_length(d->'recent_payments') = 5, 'dashboard: recent payments (owner)');
end $$;
