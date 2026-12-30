#!/bin/sh
set -eu
export ZX_APP_PASSWORD="$(cat /run/secrets/db_password)"
test -n "$ZX_APP_PASSWORD"
psql -v ON_ERROR_STOP=1 --username postgres --dbname zhixing <<'SQL'
\getenv pwd ZX_APP_PASSWORD
CREATE ROLE zhixing LOGIN PASSWORD :'pwd';
GRANT CONNECT ON DATABASE zhixing TO zhixing;
GRANT USAGE, CREATE ON SCHEMA public TO zhixing;
SQL
unset ZX_APP_PASSWORD
