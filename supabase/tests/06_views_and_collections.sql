select tests.as_user('ownerA') \g /dev/null
do $$
declare c jsonb; t date := public.gym_today(tests.uid('gymA'));
begin
  perform tests.ok((select count(*) from public.payments_v) = (select count(*) from public.payments), 'payments_v shows own gym ledger');
  perform tests.ok((select count(*) from public.payments_v where gym_id <> tests.uid('gymA')) = 0, 'payments_v is isolated');
  perform tests.ok((select count(*) from public.attendance_v where gym_id <> tests.uid('gymA')) = 0, 'attendance_v is isolated');
  perform tests.ok((select count(*) from public.audit_v where gym_id <> tests.uid('gymA')) = 0, 'audit_v is isolated');
  perform tests.ok((select recorded_by_name from public.payments_v where id = tests.uid('p1')) = 'Staff A', 'payments_v shows who recorded a payment (owner)');
  c := public.collections_summary(t, t);
  perform tests.ok((c->>'today_net_paise')::bigint = (c->>'month_net_paise')::bigint, 'collections: today equals month when everything happened today');
  perform tests.ok((c->>'range_net_paise')::bigint = (c->>'range_collected_paise')::bigint - (c->>'range_refunded_paise')::bigint - (c->>'range_reversed_paise')::bigint, 'collections: net = collected - refunded - reversed');
  perform tests.ok((select sum(value::bigint) from jsonb_each_text(c->'by_method')) = (c->>'range_net_paise')::bigint, 'collections: method breakdown adds up to the net');
end $$;
select tests.as_user('staffA') \g /dev/null
do $$ begin
  perform tests.throws($q$ select public.collections_summary(current_date, current_date) $q$, 'owner_only', 'staff cannot see collection totals');
  perform tests.ok((select count(*) from public.audit_v) = 0, 'staff cannot read audit_v');
  perform tests.ok((select count(*) from public.payments_v) > 0, 'staff can read the payment list (needed to print receipts)');
end $$;
select tests.as_user('ownerB') \g /dev/null
do $$ begin
  perform tests.ok((select count(*) from public.payments_v) = 0 and (select count(*) from public.attendance_v) = 0, 'gym B sees none of gym A views');
end $$;
