-- =====================================================================
-- Payment integrity: partial payments, pending, refunds, reversals,
-- revenue, receipt numbering, duplicate prevention, immutability, audit
-- Membership shipA1 is due 170000 paise (Rs 1,700).
-- =====================================================================
select tests.as_user('staffA') \g /dev/null
do $$
declare ms uuid := tests.uid('shipA1'); p public.payments; again public.payments;
        fy text := public.fy_label(public.gym_today(tests.uid('gymA')));
begin
  p := public.record_payment(ms, 50000, 'cash', gen_random_uuid());
  perform tests.set('p1', p.id::text);
  perform tests.ok(p.receipt_number = 'RCP/' || fy || '/0001', 'first receipt number is RCP/<fy>/0001');
  perform tests.ok((select pending_paise from public.membership_summary_v where id = ms) = 120000, 'partial payment: pending = 170000 - 50000');

  perform tests.throws(format($q$ select public.record_payment(%L, 130000, 'cash', gen_random_uuid()) $q$, ms), 'exceeds_pending', 'cannot pay more than the pending balance');
  perform tests.throws(format($q$ select public.record_payment(%L, 0, 'cash', gen_random_uuid()) $q$, ms),      'amount_invalid',  'zero amount refused');
  perform tests.throws(format($q$ select public.record_payment(%L, 100, 'bitcoin', gen_random_uuid()) $q$, ms), 'invalid_input',   'unknown method refused');

  -- same click sent twice (same idempotency key) => one payment
  again := public.record_payment(ms, 50000, 'cash', (select idempotency_key from public.payments where id = p.id));
  perform tests.ok(again.id = p.id and (select count(*) from public.payments where membership_id = ms) = 1, 'idempotency key: a retry returns the original, creates nothing');
  perform tests.throws(format($q$ select public.record_payment(%L, 60000, 'cash', %L) $q$, ms, p.idempotency_key), 'idempotency_conflict', 'same key with a different amount is refused');
  perform tests.set('key1', p.idempotency_key::text);

  -- look-alike payment within 2 minutes (different key) needs explicit confirmation
  p := public.record_payment(ms, 10000, 'upi', gen_random_uuid(), 'UPI123');
  perform tests.set('p2', p.id::text);
  perform tests.throws(format($q$ select public.record_payment(%L, 10000, 'upi', gen_random_uuid()) $q$, ms), 'possible_duplicate', 'look-alike payment is flagged');
  -- Security: staff cannot bypass duplicate-payment detection
  perform tests.throws(
    format($q$ select public.record_payment(%L, 10000, 'upi', gen_random_uuid(), null, null, true) $q$, ms),
    'owner_only',
    'staff cannot use the duplicate-payment override'
  );
-- Security: NULL must not bypass duplicate-payment detection
  perform tests.throws(
    format($q$ select public.record_payment(%L, 10000, 'upi', gen_random_uuid(), null, null, null) $q$, ms),
    'invalid_input',
    'NULL duplicate override is rejected'
  );
  perform tests.as_user('ownerA');
  p := public.record_payment(ms, 10000, 'upi', gen_random_uuid(), null, null, true);
  perform tests.set('p3', p.id::text);
  perform tests.as_user('staffA');
  p := public.record_payment(ms, 100000, 'bank_transfer', gen_random_uuid());
  perform tests.set('p4', p.id::text);

  perform tests.ok((select pending_paise from public.membership_summary_v where id = ms) = 0, 'fully paid: pending is 0');
  perform tests.throws(format($q$ select public.record_payment(%L, 1, 'cash', gen_random_uuid()) $q$, ms), 'exceeds_pending', 'no overpayment once fully paid');

  perform tests.ok((select array_agg(right(receipt_number, 4) order by receipt_number) from public.payments where kind = 'payment') = array['0001','0002','0003','0004'],
                   'receipt numbers are sequential with no gaps (failed attempts burn no numbers)');
end $$;

-- ---------------------- refunds and reversals (owner only) ------------
select tests.as_user('staffA') \g /dev/null
do $$ begin
  perform tests.throws(format($q$ select public.record_refund(%L, 1000, 'cash', 'x reason', gen_random_uuid()) $q$, tests.get('p1')), 'owner_only', 'staff cannot issue refunds');
  perform tests.throws(format($q$ select public.reverse_payment(%L, 'mistake', gen_random_uuid()) $q$, tests.get('p2')), 'owner_only', 'staff cannot reverse payments');
end $$;

select tests.as_user('ownerA') \g /dev/null
do $$
declare r public.payments; fy text := public.fy_label(public.gym_today(tests.uid('gymA'))); ms uuid := tests.uid('shipA1'); k uuid := gen_random_uuid(); r2 public.payments;
begin
  perform tests.throws(format($q$ select public.record_refund(%L, 1000, 'cash', '', gen_random_uuid()) $q$, tests.get('p1')), 'reason_required', 'refund needs a reason');
  r := public.record_refund(tests.uid('p1'), 20000, 'cash', 'Goodwill refund', k);
  perform tests.ok(r.kind = 'refund' and r.refund_of = tests.uid('p1') and r.receipt_number = 'CRN/' || fy || '/0001', 'refund creates a credit note CRN/<fy>/0001');
  r2 := public.record_refund(tests.uid('p1'), 20000, 'cash', 'Goodwill refund', k);
  perform tests.ok(r2.id = r.id, 'refund retry with same key creates nothing new');
  perform tests.throws(format($q$ select public.record_refund(%L, 40000, 'cash', 'too much', gen_random_uuid()) $q$, tests.get('p1')), 'exceeds_refundable', 'cannot refund more than was paid (30000 left)');
  r := public.record_refund(tests.uid('p1'), 30000, 'cash', 'Cancelled', gen_random_uuid());
  perform tests.ok(r.receipt_number = 'CRN/' || fy || '/0002', 'second credit note is CRN/<fy>/0002');
  perform tests.throws(format($q$ select public.record_refund(%L, 1, 'cash', 'again', gen_random_uuid()) $q$, tests.get('p1')), 'exceeds_refundable', 'fully refunded payment cannot be refunded again');
  perform tests.throws(format($q$ select public.reverse_payment(%L, 'oops', gen_random_uuid()) $q$, tests.get('p1')), 'already_adjusted', 'a refunded payment cannot also be reversed');

  perform tests.ok((select pending_paise from public.membership_summary_v where id = ms) = 0, 'a refund returns money but does not re-open the due');
  perform tests.ok((select refunded_paise from public.membership_summary_v where id = ms) = 50000, 'refunded total is tracked separately');

  -- reversal: payment recorded in error -> the due re-opens
  r := public.reverse_payment(tests.uid('p2'), 'Entered against the wrong member', gen_random_uuid());
  perform tests.ok(r.kind = 'reversal' and r.amount_paise = 10000, 'reversal cancels the full payment amount');
  perform tests.ok((select pending_paise from public.membership_summary_v where id = ms) = 10000, 'reversed payment re-opens the pending balance');
  perform tests.throws(format($q$ select public.reverse_payment(%L, 'again', gen_random_uuid()) $q$, tests.get('p2')), 'already_adjusted', 'cannot reverse twice');

  -- re-enter the corrected payment (cash, to avoid the look-alike guard)
  r := public.record_payment(ms, 10000, 'cash', gen_random_uuid());
  perform tests.ok(right(r.receipt_number, 4) = '0005', 'corrected payment gets the next receipt number (0005)');
  perform tests.ok((select pending_paise from public.membership_summary_v where id = ms) = 0, 'pending is 0 again');
end $$;

-- ---------------------- revenue ---------------------------------------
do $$
declare rep record; d jsonb;
begin
  select * into rep from public.report_monthly_revenue(1);
  perform tests.ok(rep.collected_paise = 180000 and rep.refunded_paise = 50000 and rep.reversed_paise = 10000 and rep.net_paise = 120000 and rep.payment_count = 5,
                   'revenue: net = payments (180000) - refunds (50000) - reversals (10000) = 120000');
  d := public.dashboard_stats();
  perform tests.ok((d->>'monthly_revenue_paise')::bigint = 120000, 'dashboard monthly revenue matches the report');
  perform tests.ok((select count(*) from jsonb_array_elements(d->'revenue_series')) = 6, 'dashboard has a 6-month revenue series');
end $$;
select tests.as_user('staffA') \g /dev/null
do $$
declare d jsonb;
begin
  perform tests.throws($q$ select * from public.report_monthly_revenue(1) $q$, 'owner_only', 'staff cannot run the revenue report');
  d := public.dashboard_stats();
  perform tests.ok(not (d ? 'monthly_revenue_paise') and not (d ? 'revenue_series') and not (d ? 'recent_payments'), 'staff dashboard contains no revenue figures');
  perform tests.ok(d ? 'total_members', 'staff dashboard still shows operational counts');
end $$;

-- ---------------------- immutability ----------------------------------
select tests.as_admin() \g /dev/null
do $$ begin
  perform tests.throws($q$ update public.payments set amount_paise = 1 $q$,   'ledger_is_append_only', 'even the database owner cannot edit a payment');
  perform tests.throws($q$ delete from public.payments $q$,                    'ledger_is_append_only', 'even the database owner cannot delete a payment');
  perform tests.throws($q$ truncate public.payments cascade $q$,               'ledger_is_append_only', 'payments cannot be truncated');
  perform tests.throws($q$ update public.audit_logs set action = 'DELETE' $q$, 'ledger_is_append_only', 'audit log cannot be edited');
  perform tests.throws($q$ delete from public.audit_logs $q$,                  'ledger_is_append_only', 'audit log cannot be deleted');
  perform tests.ok((select count(*) from public.audit_logs where table_name = 'payments' and action = 'INSERT') = (select count(*) from public.payments), 'every ledger entry has an audit record');
  perform tests.ok((select actor_id from public.audit_logs where table_name = 'payments' and record_id = tests.get('p1')) = tests.uid('staffA'), 'audit log records who recorded the payment');
end $$;

-- ---------------------- GST ---------------------------------------------
select tests.as_user('ownerA') \g /dev/null
do $$ begin
  update public.gym_settings set gst_enabled = true, gstin = '27ABCDE1234F1Z5', gst_rate_percent = 18;
end $$;
select tests.as_user('staffA') \g /dev/null
do $$
declare ms uuid; p public.payments;
begin
  ms := (public.assign_membership(tests.uid('mA6'), tests.uid('planMonth'))).id;
  perform tests.set('shipA6', ms::text);
  p := public.record_payment(ms, 11800, 'cash', gen_random_uuid());
  perform tests.set('pGst', p.id::text);
  perform tests.ok(p.taxable_paise = 10000 and p.tax_paise = 1800 and p.gst_rate_percent = 18 and p.gstin = '27ABCDE1234F1Z5', 'GST receipt: 11800 = 10000 taxable + 1800 tax, GSTIN snapshot saved');
end $$;
select tests.as_user('ownerA') \g /dev/null
do $$
declare r public.payments;
begin
  r := public.record_refund(tests.uid('pGst'), 5900, 'cash', 'Half refund', gen_random_uuid());
  perform tests.ok(r.taxable_paise = 5000 and r.tax_paise = 900, 'credit note splits tax in the same proportion (5000 + 900)');
  update public.gym_settings set gst_enabled = false;
  perform tests.ok((select gst_rate_percent from public.payments where id = tests.uid('pGst')) = 18, 'turning GST off later does not change old receipts');
  perform tests.ok((select count(*) from public.audit_logs where table_name = 'gym_settings') >= 2, 'settings changes are audited');
end $$;
