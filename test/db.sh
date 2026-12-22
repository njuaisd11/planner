# Starts a throwaway Postgres in /tmp and loads schema.sql twice (it must be safe to run again).
B=/usr/lib/postgresql/16/bin; rm -rf /tmp/pgd /tmp/pgs; mkdir -p /tmp/pgd /tmp/pgs; chown postgres /tmp/pgd /tmp/pgs
su postgres -c "$B/initdb -D /tmp/pgd -A trust >/dev/null && $B/pg_ctl -D /tmp/pgd -o '-p 5499 -k /tmp/pgs -h \"\"' -l /tmp/pgs/log -w start" >/dev/null
P="psql -h /tmp/pgs -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"
$P <<'S'
create role anon nologin; create role authenticated nologin; create schema auth; grant usage on schema auth, public to anon, authenticated;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims',true)::json->>'sub','')::uuid $$;
create publication supabase_realtime;
S
$P -f supabase/schema.sql 2>&1 | grep -v NOTICE; $P -f supabase/schema.sql 2>&1 | grep -v NOTICE; echo schema ok
