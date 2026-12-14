#!/bin/sh
# Start Authentik (server + worker) on the app's own Postgres (its tables are authentik_*, django_*,
# auth_* and guardian_*, beside Showroom's; its default_schema setting is only partly honoured), then make sure
# Showroom's OIDC app, team group and seeded test accounts exist. Every value comes from the env:
#   DATABASE_URL (Kilter postgres), IDP_SECRET_KEY, AUTHENTIK_CLIENT_ID, AUTHENTIK_CLIENT_SECRET,
#   APP_URL, SHOWROOM_TEST_TEAM_PASSWORD, SHOWROOM_TEST_CLIENT_PASSWORD (Kilter app secrets).
set -eu

eval "$(python3 - <<'PY'
import os, shlex
from urllib.parse import urlparse, unquote, parse_qs
u = urlparse(os.environ["DATABASE_URL"])
q = parse_qs(u.query)
env = {
    "AUTHENTIK_POSTGRESQL__HOST": u.hostname or "localhost",
    "AUTHENTIK_POSTGRESQL__PORT": str(u.port or 5432),
    "AUTHENTIK_POSTGRESQL__USER": unquote(u.username or ""),
    "AUTHENTIK_POSTGRESQL__PASSWORD": unquote(u.password or ""),
    "AUTHENTIK_POSTGRESQL__NAME": u.path.lstrip("/"),
}
if "sslmode" in q:
    env["AUTHENTIK_POSTGRESQL__SSLMODE"] = q["sslmode"][0]
for k, v in env.items():
    print(f"export {k}={shlex.quote(v)}")
PY
)"
export AUTHENTIK_SECRET_KEY="${IDP_SECRET_KEY:?IDP_SECRET_KEY is not set}"
export AUTHENTIK_DISABLE_UPDATE_CHECK=true AUTHENTIK_ERROR_REPORTING__ENABLED=false AUTHENTIK_DISABLE_STARTUP_ANALYTICS=true
# Requests reach Authentik through the app's proxy on the app's own domain.
export AUTHENTIK_LISTEN__TRUSTED_PROXY_CIDRS="${AUTHENTIK_LISTEN__TRUSTED_PROXY_CIDRS:-10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8,::1/128,fd00::/8}"


ak allinone &
pid=$!

python3 - <<'PY'
import time, urllib.request
for _ in range(600):
    try:
        urllib.request.urlopen("http://127.0.0.1:9000/-/health/ready/", timeout=3)
        break
    except Exception:
        time.sleep(2)
print("idp: authentik is ready")
PY

# The worker applies the default blueprints; wait for the flows Showroom's provider needs.
ak shell < /showroom/setup.py || echo "idp: setup failed; it runs again on the next start"
wait "$pid"
