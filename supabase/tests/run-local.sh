#!/usr/bin/env bash
# Runs every migration and every SQL test on a throw-away local PostgreSQL database.
# Needs a local PostgreSQL server + psql. (On Supabase CLI you can also run these
# files with `supabase db reset` + psql.)   Usage: npm run test:db
set -uo pipefail
cd "$(dirname "$0")/../.."
DB=gymos_test
q() { psql -v ON_ERROR_STOP=1 -q -X "$@"; }
q -d postgres -c "drop database if exists $DB" -c "create database $DB" 2>&1 | grep -v NOTICE
q -d $DB -f supabase/tests/local_shim.sql || exit 1
for f in supabase/migrations/*.sql; do echo "-> $f"; q -d $DB -f "$f" || { echo "MIGRATION FAILED: $f"; exit 1; }; done
for f in supabase/tests/[0-9]*.sql; do
  echo "== $f"
  q -d $DB -f "$f" 2>&1 | sed 's/^psql:[^ ]* //' | grep -v "^NOTICE:  schema" ; [ "${PIPESTATUS[0]}" -eq 0 ] || { echo "FAILED in $f"; exit 1; }
done
bash supabase/tests/concurrency.sh $DB || exit 1
echo "ALL DATABASE TESTS PASSED"
