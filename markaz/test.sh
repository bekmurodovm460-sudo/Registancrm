#!/usr/bin/env bash
# schema.sql ni vaqtinchalik Postgres'da sinaydi (markazlar bir-birini ko'rmasligi, rollar, obuna).
set -euo pipefail
cd "$(dirname "$0")"
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
D=$(mktemp -d); chmod 755 "$D"; cp schema.sql test.sql "$D"/; chmod 644 "$D"/*.sql
run() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D"
run "$BIN/initdb -D $D/db -A trust -U postgres >/dev/null"
run "$BIN/pg_ctl -D $D/db -o '-k $D -p 54329 -h \"\"' -l $D/log -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $D/db -w stop >/dev/null"; rm -rf "$D"' EXIT
run "cd $D && psql -h $D -p 54329 -U postgres -v ON_ERROR_STOP=1 -q -f test.sql"
