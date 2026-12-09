#!/usr/bin/env bash
# 8 browsers press "Save payment" at the same instant with the SAME idempotency key,
# and 8 more race for the last rupees of a balance. Expect exactly one winner each time.
DB=${1:-gymos_test}
q() { psql -v ON_ERROR_STOP=0 -q -X -t -A -d "$DB" "$@"; }
OWNER=$(q -c "select v from tests.vars where k='ownerA'")
SHIP=$(q -c "select v from tests.vars where k='shipA6'")      # due 170000, paid 11800, refunded 5900
KEY=$(q -c "select gen_random_uuid()")
BEFORE=$(q -c "select count(*) from public.payments where membership_id='$SHIP'")
for i in $(seq 1 8); do
  q -c "select set_config('request.jwt.claim.sub','$OWNER',false); set role authenticated; select id from public.record_payment('$SHIP', 20000, 'cash', '$KEY')" > /tmp/conc_$i.out 2>&1 &
done; wait
AFTER=$(q -c "select count(*) from public.payments where membership_id='$SHIP'")
DISTINCT=$(cat /tmp/conc_*.out | grep -E '^[0-9a-f-]{36}$' | grep -v "$OWNER" | sort -u | wc -l)
[ $((AFTER-BEFORE)) -eq 1 ] && [ "$DISTINCT" -eq 1 ] || { echo "CONCURRENCY FAILED (same key): created $((AFTER-BEFORE)), distinct ids $DISTINCT"; exit 1; }
echo "ok - 8 simultaneous submits with one key created exactly 1 payment"

# race for the remaining balance: pending is 170000-11800-20000 = 138200; 8 x different keys of 30000 -> only 4 can fit (4*30000=120000, 5th would be 150000>138200)
for i in $(seq 1 8); do
  q -c "select set_config('request.jwt.claim.sub','$OWNER',false); set role authenticated; select receipt_number from public.record_payment('$SHIP', 30000, 'cash', gen_random_uuid(), null, null, true)" > /tmp/race_$i.out 2>&1 &
done; wait
OK=$(cat /tmp/race_*.out | grep -c '^RCP/')
PEND=$(q -c "select pending_paise from public.membership_summary_v where id='$SHIP'" 2>/dev/null || q -c "select greatest(total_due_paise - (select coalesce(sum(case when kind='payment' then amount_paise when kind='reversal' then -amount_paise end),0) from public.payments where membership_id='$SHIP'),0) from public.memberships where id='$SHIP'")
[ "$OK" -eq 4 ] && [ "$PEND" -eq 18200 ] || { echo "CONCURRENCY FAILED (overpay race): accepted $OK, pending $PEND"; cat /tmp/race_*.out; exit 1; }
DUP=$(q -c "select count(*) - count(distinct receipt_number) from public.payments")
GAPS=$(q -c "select count(*) from (select right(receipt_number,4)::int n from public.payments where kind='payment' order by 1) s where n not in (select generate_series(1,(select count(*) from public.payments where kind='payment')))")
[ "$DUP" -eq 0 ] && [ "$GAPS" -eq 0 ] || { echo "RECEIPT NUMBERING FAILED: dup=$DUP gaps=$GAPS"; exit 1; }
echo "ok - 8 simultaneous payments: exactly 4 accepted, never overpaid, receipt numbers gap-free and unique"
