#!/usr/bin/env bash
# Copy the live Supabase cloud database (tables, data, sign-in accounts) into this server.
# Run as root after setup.sh:  sudo bash migrate.sh
# Can be run again (practice first, then the final copy at switch-over): it REPLACES this server's database.
#   sudo bash migrate.sh           practice copy: scheduled reminders/auto punch-out stay OFF here (no double notifications)
#   sudo bash migrate.sh --final   switch-over copy: turns them on here
set -euo pipefail
FINAL=0; [ "${1:-}" = "--final" ] && FINAL=1
DIR=/opt/shaff-backend; cd "$DIR"
OLD_REF=cpotplthflijyiewjdii
W=/root/shaff-migrate; mkdir -p "$W"; chmod 700 "$W"
say() { printf '\n\033[1;32m== %s\033[0m\n' "$*"; }
PW=$(grep -m1 '^POSTGRES_PASSWORD=' .env | cut -d= -f2-)
local_sql() { docker compose exec -T -e PGPASSWORD="$PW" db psql -h localhost -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q "$@"; }

if ! command -v supabase >/dev/null; then
  say "Installing the Supabase command-line tool"
  curl -fsSL https://github.com/supabase/cli/releases/latest/download/supabase_linux_amd64.tar.gz | tar -xz -C /usr/local/bin supabase
fi

echo "Supabase dashboard > Connect > Session pooler: copy the URI and put the database password in it."
read -r -s -p "Cloud database URI (typing is hidden): " OLD; echo
cloud_sql() { docker run --rm -i --network host postgres:17-alpine psql "$OLD" -At -v ON_ERROR_STOP=1 "$@"; }

say "Versions"
CV=$(cloud_sql -c 'show server_version_num'); LV=$(local_sql -At -c 'show server_version_num')
echo "cloud $CV, this server $LV"
if [ $((CV / 10000)) -gt $((LV / 10000)) ]; then echo "STOP: the cloud database is newer than this server's. Tell Claude." >&2; exit 1; fi

CA=$(cloud_sql -c 'select max(version) from auth.schema_migrations'); LA=$(local_sql -At -c 'select max(version) from auth.schema_migrations')
echo "sign-in tables: cloud $CA, this server $LA"
if [ "$CA" \> "$LA" ]; then echo "STOP: the cloud's sign-in tables are newer than this server's. Tell Claude." >&2; exit 1; fi

say "Dumping the cloud database"
supabase db dump --db-url "$OLD" -f "$W/roles.sql" --role-only
supabase db dump --db-url "$OLD" -f "$W/schema.sql"
supabase db dump --db-url "$OLD" -f "$W/data.sql" --use-copy --data-only
ls -la "$W"

read -r -p "This REPLACES the database on this server. Type YES to go on: " ok; [ "$ok" = YES ] || exit 1
say "Fresh database"
docker compose down >/dev/null
rm -rf volumes/db/data
docker compose up -d
echo "waiting for the database and sign-in service to be ready..."
for i in $(seq 100); do
  [ "$(local_sql -At -c "select count(*) from information_schema.tables where table_schema='auth' and table_name='identities'" 2>/dev/null)" = 1 ] \
    && [ "$(local_sql -At -c "select count(*) from information_schema.schemata where schema_name='storage'" 2>/dev/null)" = 1 ] && break
  sleep 3
done
sleep 10

say "Restoring"
for f in roles schema data; do docker compose cp "$W/$f.sql" "db:/tmp/$f.sql" >/dev/null; done
local_sql --single-transaction --file /tmp/roles.sql --file /tmp/schema.sql --command 'SET session_replication_role = replica' --file /tmp/data.sql
docker compose exec -T db rm -f /tmp/roles.sql /tmp/schema.sql /tmp/data.sql
docker compose stop storage imgproxy realtime >/dev/null 2>&1 || true

say "Pointing notifications at this server and restarting the scheduled jobs"
local_sql <<SQL
do \$\$ declare r record; begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosrc like '%$OLD_REF.supabase.co%' loop
    execute replace(pg_get_functiondef(r.oid), 'https://$OLD_REF.supabase.co/functions/v1/', 'http://kong:8000/functions/v1/');
  end loop;
end \$\$;
-- the dump leaves out triggers on Supabase's own sign-in table: put the new-account trigger back
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobname) from cron.job where jobname in ('auto-punch-out', 'push-reminders');
SQL
if [ "$FINAL" = 1 ]; then
  local_sql <<'SQL'
select cron.schedule('auto-punch-out', '*/15 * * * *', 'select public.auto_punch_out()');
select cron.schedule('push-reminders', '*/5 * * * *', 'select public.push_reminders()');
SQL
  echo "Scheduled jobs ON here. Now stop them on the cloud (Supabase SQL editor):"
  echo "  select cron.unschedule(jobname) from cron.job;"
else
  echo "Practice copy: scheduled jobs left OFF here."
fi
docker compose restart auth rest functions >/dev/null

say "Check: rows in every table, cloud vs this server"
Q="select format('%s.%s', schemaname, relname) from pg_stat_user_tables where schemaname in ('public','auth') order by 1"
printf '%-40s %8s %8s\n' table cloud here
bad=0
for t in $(cloud_sql -c "$Q"); do
  c=$(cloud_sql -c "select count(*) from $t"); l=$(local_sql -At -c "select count(*) from $t" 2>/dev/null || echo missing)
  [ "$c" = "$l" ] && m="" || { m="  <-- differs"; bad=1; }
  printf '%-40s %8s %8s%s\n' "$t" "$c" "$l" "$m"
done
left=$(local_sql -At -c "select count(*) from pg_proc where prosrc like '%$OLD_REF%'")
echo "functions still pointing at the cloud: $left"
local_sql -At -c "select jobname || '  ' || schedule from cron.job"
echo "(On a practice copy, busy tables such as member_sessions, notifications and auth sessions can differ: the cloud kept working meanwhile.)"
[ "$bad" = 0 ] && [ "$left" = 0 ] && echo "ALL MATCH" || echo "Something differs: send this output to Claude"
