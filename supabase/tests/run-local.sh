#!/usr/bin/env bash
# Runs migrations and SQL tests against a disposable local PostgreSQL database.
# Never use this script against a hosted or production database.

set -uo pipefail
cd "$(dirname "$0")/../.."

DB=gymos_test
LOCAL_SOCKET=/var/run/postgresql
LOCAL_PORT=5432

# Prevent connection environment variables from redirecting tests.
unset PGHOST PGHOSTADDR PGPORT PGSERVICE PGSERVICEFILE PGDATABASE PGOPTIONS

export PGHOST="$LOCAL_SOCKET"
export PGPORT="$LOCAL_PORT"

q() {
  psql -v ON_ERROR_STOP=1 -q -X \
    -h "$LOCAL_SOCKET" -p "$LOCAL_PORT" "$@"
}

# Verify the connection before destructive operations.
CONNECTION=$(q -d postgres -t -A -c \
  "select case when inet_server_addr() is null
    and current_database() = 'postgres'
    then 'local_socket' else 'unsafe' end") || exit 1

if [ "$CONNECTION" != "local_socket" ]; then
  echo "SAFETY CHECK FAILED: expected local PostgreSQL socket"
  exit 1
fi

echo "Verified local PostgreSQL connection."
echo "Recreating disposable database: $DB"

q -d postgres -c "drop database if exists $DB" || {
  echo "FAILED: could not drop test database"
  exit 1
}

q -d postgres -c "create database $DB" || {
  echo "FAILED: could not create test database"
  exit 1
}

q -d "$DB" -f supabase/tests/local_shim.sql || exit 1

for f in supabase/migrations/*.sql; do
  echo "-> $f"
  q -d "$DB" -f "$f" || {
    echo "MIGRATION FAILED: $f"
    exit 1
  }
done

for f in supabase/tests/[0-9]*.sql; do
  echo "== $f"

  q -d "$DB" -f "$f" 2>&1 |
    sed 's/^psql:[^ ]* //' |
    grep -v "^NOTICE:  schema"

  [ "${PIPESTATUS[0]}" -eq 0 ] || {
    echo "FAILED in $f"
    exit 1
  }
done

bash supabase/tests/concurrency.sh "$DB" || exit 1

echo "ALL DATABASE TESTS PASSED"