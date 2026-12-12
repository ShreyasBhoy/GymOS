#!/usr/bin/env bash
# 8 browsers press "Save payment" at the same instant with the SAME idempotency key,
# and 8 more race for the last rupees of a balance. Expect exactly one winner each time.
set -uo pipefail

DB=${1:-gymos_test}
LOCAL_SOCKET=/var/run/postgresql
LOCAL_PORT=5432

if [ "$DB" != "gymos_test" ]; then
  echo "SAFETY CHECK FAILED: only gymos_test is allowed"
  exit 1
fi

unset PGHOST PGHOSTADDR PGPORT PGSERVICE PGSERVICEFILE PGDATABASE PGOPTIONS

q() {
  psql -v ON_ERROR_STOP=1 -q -X -t -A \
    -h "$LOCAL_SOCKET" -p "$LOCAL_PORT" -d "$DB" "$@"
}

CONNECTION=$(q -c "
  select case
    when inet_server_addr() is null
      and current_database() = 'gymos_test'
    then 'safe'
    else 'unsafe'
  end
") || exit 1

if [ "$CONNECTION" != "safe" ]; then
  echo "SAFETY CHECK FAILED: expected local test database"
  exit 1
fi

TMP_DIR=$(mktemp -d) || exit 1
trap 'rm -rf -- "$TMP_DIR"' EXIT

echo "Concurrency tests: verified local test database."
# Load payment test fixtures.
OWNER=$(q -c "select v from tests.vars where k='ownerA'") || exit 1
SHIP=$(q -c "select v from tests.vars where k='shipA6'") || exit 1
KEY=$(q -c "select gen_random_uuid()") || exit 1

if [ -z "$OWNER" ] || [ -z "$SHIP" ] || [ -z "$KEY" ]; then
  echo "FAILED: missing payment test fixtures"
  exit 1
fi

# Test 1: Eight requests using the same idempotency key.
BEFORE=$(q -c "
  select count(*) from public.payments
  where membership_id='$SHIP'
") || exit 1

PIDS=()

for i in $(seq 1 8); do
  q -c "
    select set_config('request.jwt.claim.sub','$OWNER',false);
    set role authenticated;
    select id from public.record_payment(
      '$SHIP', 20000, 'cash', '$KEY'
    )
  " > "$TMP_DIR/conc_$i.out" 2>&1 &

  PIDS+=("$!")
done

FAILED=0

for pid in "${PIDS[@]}"; do
  wait "$pid" || FAILED=$((FAILED + 1))
done

AFTER=$(q -c "
  select count(*) from public.payments
  where membership_id='$SHIP'
") || exit 1

DISTINCT=$(grep -hE '^[0-9a-f-]{36}$' "$TMP_DIR"/conc_*.out |
  grep -v "$OWNER" | sort -u | wc -l)

if [ "$FAILED" -ne 0 ] ||
   [ "$((AFTER-BEFORE))" -ne 1 ] ||
   [ "$DISTINCT" -ne 1 ]; then
  echo "CONCURRENCY FAILED: same idempotency key"
  cat "$TMP_DIR"/conc_*.out
  exit 1
fi

echo "ok - 8 simultaneous submits returned one payment"

# Test 2: Eight requests competing for the remaining balance.
PIDS=()

for i in $(seq 1 8); do
  q -c "
    select set_config('request.jwt.claim.sub','$OWNER',false);
    set role authenticated;
    select receipt_number from public.record_payment(
      '$SHIP', 30000, 'cash',
      gen_random_uuid(), null, null, true
    )
  " > "$TMP_DIR/race_$i.out" 2>&1 &

  PIDS+=("$!")
done

FAILED=0

for pid in "${PIDS[@]}"; do
  wait "$pid" || FAILED=$((FAILED + 1))
done

OK=$(grep -h '^RCP/' "$TMP_DIR"/race_*.out | wc -l)

REJECTED=$(grep -lE 'ERROR:.*exceeds_pending' \
  "$TMP_DIR"/race_*.out | wc -l)

PEND=$(q -c "
  select pending_paise
  from public.membership_summary_v
  where id='$SHIP'
") || exit 1

if [ "$OK" -ne 4 ] ||
   [ "$FAILED" -ne 4 ] ||
   [ "$REJECTED" -ne 4 ] ||
   [ "$PEND" != "18200" ]; then
  echo "CONCURRENCY FAILED: overpayment race"
  cat "$TMP_DIR"/race_*.out
  exit 1
fi

# Test 3: Receipt uniqueness within each gym.
DUP=$(q -c "
  select count(*)
  from (
    select gym_id, receipt_number
    from public.payments
    group by gym_id, receipt_number
    having count(*) > 1
  ) duplicates
") || exit 1

# Test 4: Gap-free numbering per gym, receipt type and FY.
GAPS=$(q -c "
  select count(*)
  from (
    select
      gym_id,
      split_part(receipt_number, '/', 1) as receipt_type,
      split_part(receipt_number, '/', 2) as financial_year,
      split_part(receipt_number, '/', 3)::bigint as number,
      row_number() over (
        partition by
          gym_id,
          split_part(receipt_number, '/', 1),
          split_part(receipt_number, '/', 2)
        order by split_part(receipt_number, '/', 3)::bigint
      ) as expected_number
    from public.payments
  ) numbered
  where number <> expected_number
") || exit 1

if [ "$DUP" -ne 0 ] || [ "$GAPS" -ne 0 ]; then
  echo "RECEIPT NUMBERING FAILED: duplicates=$DUP gaps=$GAPS"
  exit 1
fi

echo "ok - 8 simultaneous payments: exactly 4 accepted"
echo "ok - 4 rejected payments returned exceeds_pending"
echo "ok - remaining balance is correct"
echo "ok - receipt and credit note numbering is unique and gap-free per gym and FY"

# Test 5: Concurrent public enquiries from the same phone.
GYM_B=$(q -c "
  select v from tests.vars where k='gymB'
") || exit 1

TEST_PHONE="9800000001"

if [ -z "$GYM_B" ]; then
  echo "FAILED: missing gym B fixture"
  exit 1
fi

BEFORE=$(q -c "
  select count(*)
  from public.enquiries
  where gym_id='$GYM_B'
    and phone='$TEST_PHONE'
") || exit 1

if [ "$BEFORE" -ne 0 ]; then
  echo "FAILED: enquiry test phone is not fresh"
  exit 1
fi

PIDS=()

for i in $(seq 1 8); do
  q -c "
    set statement_timeout = '15s';
    set role anon;

    select public.submit_enquiry(
      'beastmode',
      'Concurrency Test $i',
      '$TEST_PHONE'
    );
  " > "$TMP_DIR/enquiry_phone_$i.out" 2>&1 &

  PIDS+=("$!")
done

FAILED=0

for pid in "${PIDS[@]}"; do
  wait "$pid" || FAILED=$((FAILED + 1))
done

OK=$(grep -h '^t$' \
  "$TMP_DIR"/enquiry_phone_*.out | wc -l)

REJECTED=$(grep -lE 'ERROR:.*rate_limited' \
  "$TMP_DIR"/enquiry_phone_*.out | wc -l)

AFTER=$(q -c "
  select count(*)
  from public.enquiries
  where gym_id='$GYM_B'
    and phone='$TEST_PHONE'
") || exit 1

if [ "$OK" -ne 3 ] ||
   [ "$FAILED" -ne 5 ] ||
   [ "$REJECTED" -ne 5 ] ||
   [ "$((AFTER-BEFORE))" -ne 3 ]; then

  echo "CONCURRENCY FAILED: phone enquiry rate limit"
  echo "Accepted: $OK"
  echo "Failed: $FAILED"
  echo "Rate limited: $REJECTED"
  echo "Stored: $((AFTER-BEFORE))"

  cat "$TMP_DIR"/enquiry_phone_*.out
  exit 1
fi

echo "ok - 8 concurrent enquiries from one phone: exactly 3 accepted"
echo "ok - 5 rejected enquiries returned rate_limited"
echo "ok - only 3 enquiries were stored"

# Test 6: Concurrent enquiries near the gym-wide hourly limit.

GYM_A=$(q -c "
  select v from tests.vars where k='gymA'
") || exit 1

if [ -z "$GYM_A" ]; then
  echo "FAILED: missing gym A fixture"
  exit 1
fi

RECENT=$(q -c "
  select count(*)
  from public.enquiries
  where gym_id='$GYM_A'
    and created_at > now() - interval '1 hour'
") || exit 1

if [ "$RECENT" -gt 96 ]; then
  echo "FAILED: too many existing enquiry fixtures"
  exit 1
fi

SEED_COUNT=$((96-RECENT))

# Prepare exactly 96 recent enquiries.
q -c "
  insert into public.enquiries (
    gym_id, name, phone
  )
  select
    '$GYM_A',
    'Rate Limit Fixture ' || n,
    '981' || lpad(n::text, 7, '0')
  from generate_series(1, $SEED_COUNT) as n
" || exit 1

BEFORE=$(q -c "
  select count(*)
  from public.enquiries
  where gym_id='$GYM_A'
    and created_at > now() - interval '1 hour'
") || exit 1

if [ "$BEFORE" -ne 96 ]; then
  echo "FAILED: expected exactly 96 recent enquiries"
  exit 1
fi

PIDS=()

for i in $(seq 1 8); do
  q -c "
    set statement_timeout = '15s';
    set role anon;

    select public.submit_enquiry(
      'ironpulse',
      'Gym Concurrency Test $i',
      '982000000$i'
    );
  " > "$TMP_DIR/enquiry_gym_$i.out" 2>&1 &

  PIDS+=("$!")
done

FAILED=0

for pid in "${PIDS[@]}"; do
  wait "$pid" || FAILED=$((FAILED + 1))
done

OK=$(grep -h '^t$' \
  "$TMP_DIR"/enquiry_gym_*.out | wc -l)

REJECTED=$(grep -lE 'ERROR:.*rate_limited' \
  "$TMP_DIR"/enquiry_gym_*.out | wc -l)

AFTER=$(q -c "
  select count(*)
  from public.enquiries
  where gym_id='$GYM_A'
    and created_at > now() - interval '1 hour'
") || exit 1

if [ "$OK" -ne 4 ] ||
   [ "$FAILED" -ne 4 ] ||
   [ "$REJECTED" -ne 4 ] ||
   [ "$AFTER" -ne 100 ]; then

  echo "CONCURRENCY FAILED: gym enquiry rate limit"
  echo "Accepted: $OK"
  echo "Failed: $FAILED"
  echo "Rate limited: $REJECTED"
  echo "Recent enquiries: $AFTER"

  cat "$TMP_DIR"/enquiry_gym_*.out
  exit 1
fi

echo "ok - gym-wide enquiry limit: exactly 4 of 8 accepted"
echo "ok - 4 excess enquiries returned rate_limited"
echo "ok - gym hourly enquiry count never exceeded 100 at completion"

# Test 7: Historical enquiries must not consume hourly quota.
HISTORY_PHONE="9830000001"

# Seed 100 historical enquiries from the same phone.
q -c "
  insert into public.enquiries (
    gym_id, name, phone, created_at
  )
  select
    '$GYM_B',
    'Historical Enquiry ' || n,
    '$HISTORY_PHONE',
    now() - interval '2 hours'
  from generate_series(1, 100) as n
" || exit 1

# A new enquiry must still be accepted.
RESULT=$(q -c "
  set role anon;

  select public.submit_enquiry(
    'beastmode',
    'New Enquiry After Historical Records',
    '$HISTORY_PHONE'
  );
") || exit 1

TOTAL=$(q -c "
  select count(*)
  from public.enquiries
  where gym_id='$GYM_B'
    and phone='$HISTORY_PHONE'
") || exit 1

RECENT=$(q -c "
  select count(*)
  from public.enquiries
  where gym_id='$GYM_B'
    and phone='$HISTORY_PHONE'
    and created_at > now() - interval '1 hour'
") || exit 1

if [ "$RESULT" != "t" ] ||
   [ "$TOTAL" -ne 101 ] ||
   [ "$RECENT" -ne 1 ]; then

  echo "FAILED: historical enquiry exclusion"
  echo "Result: $RESULT"
  echo "Total enquiries: $TOTAL"
  echo "Recent enquiries: $RECENT"
  exit 1
fi

echo "ok - historical enquiries do not consume phone-level quota"
echo "ok - historical enquiries do not consume gym-level quota"
echo "ok - historical enquiry records are preserved"

# Test 8: Controlled lock contention and cross-gym independence.

HOLDER_APP="gymos_holder_$$"
WORKER_APP="gymos_workers_$$"

# Hold the actual Iron Pulse enquiry lock.
PGAPPNAME="$HOLDER_APP" q -c "
  begin;
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'gymos:enquiry:' || '$GYM_A', 0
    )
  );
  select pg_sleep(15);
  commit;
" > "$TMP_DIR/lock_holder.out" 2>&1 &

HOLDER_PID=$!

# Wait until PostgreSQL confirms the holder acquired its lock.
READY=0

for attempt in $(seq 1 50); do
  READY=$(q -c "
    select count(*)
    from pg_stat_activity a
    join pg_locks l on l.pid = a.pid
    where a.application_name='$HOLDER_APP'
      and a.wait_event='PgSleep'
      and l.locktype='advisory'
      and l.granted
  ") || exit 1

  if [ "$READY" -eq 1 ]; then
    break
  fi

  sleep 0.1
done

if [ "$READY" -ne 1 ]; then
  echo "FAILED: advisory lock holder not ready"
  cat "$TMP_DIR/lock_holder.out"
  exit 1
fi

echo "ok - Iron Pulse advisory lock acquired"

# Launch eight anonymous requests against the locked gym.
PIDS=()

for i in $(seq 1 8); do
  PGAPPNAME="$WORKER_APP" q -c "
    set statement_timeout = '30s';
    set role anon;

    select public.submit_enquiry(
      'ironpulse',
      'Controlled Lock Test $i',
      '984000000$i'
    );
  " > "$TMP_DIR/controlled_$i.out" 2>&1 &

  PIDS+=("$!")
done

# Verify all eight requests are waiting for an advisory lock.
WAITING=0

for attempt in $(seq 1 50); do
  WAITING=$(q -c "
    select count(*)
    from pg_stat_activity
    where application_name='$WORKER_APP'
      and wait_event_type='Lock'
      and wait_event='advisory'
  ") || exit 1

  if [ "$WAITING" -eq 8 ]; then
    break
  fi

  sleep 0.1
done

if [ "$WAITING" -ne 8 ]; then
  echo "FAILED: expected 8 waiting requests, got $WAITING"
  exit 1
fi

echo "ok - all 8 requests confirmed waiting for advisory lock"

# Beast Mode must remain operational while Iron Pulse is locked.
RESULT=$(q -c "
  set lock_timeout = '1s';
  set statement_timeout = '5s';
  set role anon;

  select public.submit_enquiry(
    'beastmode',
    'Independent Gym Enquiry',
    '9850000001'
  );
") || exit 1

if [ "$RESULT" != "t" ]; then
  echo "FAILED: cross-gym lock independence"
  exit 1
fi

# Confirm Iron Pulse's lock was still held.
STILL_LOCKED=$(q -c "
  select count(*)
  from pg_stat_activity a
  join pg_locks l on l.pid = a.pid
  where a.application_name='$HOLDER_APP'
    and l.locktype='advisory'
    and l.granted
") || exit 1

if [ "$STILL_LOCKED" -ne 1 ]; then
  echo "FAILED: lock released before independence verification"
  exit 1
fi

echo "ok - Beast Mode accepts enquiries while Iron Pulse is locked"

# Wait for the holder to release the lock.
wait "$HOLDER_PID" || exit 1

FAILED=0

for pid in "${PIDS[@]}"; do
  wait "$pid" || FAILED=$((FAILED + 1))
done

REJECTED=$(grep -lE 'ERROR:.*rate_limited' \
  "$TMP_DIR"/controlled_*.out | wc -l)

AFTER=$(q -c "
  select count(*)
  from public.enquiries
  where gym_id='$GYM_A'
    and created_at > now() - interval '1 hour'
") || exit 1

if [ "$FAILED" -ne 8 ] ||
   [ "$REJECTED" -ne 8 ] ||
   [ "$AFTER" -ne 100 ]; then

  echo "FAILED: controlled advisory lock test"
  cat "$TMP_DIR"/controlled_*.out
  exit 1
fi

echo "ok - all 8 waiting requests rejected after lock release"
echo "ok - Iron Pulse hourly quota remains exactly 100"
echo "ok - controlled lock contention and gym independence verified"