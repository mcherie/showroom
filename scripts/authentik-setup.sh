#!/usr/bin/env bash
# Set up the local Authentik for Showroom: default flows, an OIDC provider and app,
# a "showroom-team" group, and two seeded test accounts. Idempotent.
#
# Reads from secrets.env (git-ignored): AUTHENTIK_CLIENT_ID, AUTHENTIK_CLIENT_SECRET,
# SHOWROOM_TEST_TEAM_PASSWORD, SHOWROOM_TEST_CLIENT_PASSWORD. Missing ones are generated
# and appended. Values travel to the pod on stdin only, never as arguments.
set -euo pipefail
cd "$(dirname "$0")/.."
export KUBECONFIG="${KUBECONFIG:-$HOME/.cache/kilter/showroom/kubeconfig}"
NS="${NS:-showroom-dev}"
APP_URL="${APP_URL:-http://localhost:31297}"
umask 077
touch secrets.env
for key in AUTHENTIK_CLIENT_SECRET SHOWROOM_TEST_TEAM_PASSWORD SHOWROOM_TEST_CLIENT_PASSWORD; do
  grep -q "^$key=" secrets.env || printf '%s=%s\n' "$key" "$(openssl rand -hex 24)" >> secrets.env
done
grep -q '^AUTHENTIK_CLIENT_ID=' secrets.env || printf 'AUTHENTIK_CLIENT_ID=showroom\n' >> secrets.env
set -a; . ./secrets.env; set +a

for bp in system/providers-oauth2.yaml default/flow-default-authentication-flow.yaml \
  default/flow-default-provider-authorization-implicit-consent.yaml default/flow-default-invalidation-flow.yaml \
  default/flow-default-provider-invalidation.yaml default/default-brand.yaml; do
  kubectl exec -n "$NS" deploy/authentik -- ak apply_blueprint "$bp" >/dev/null 2>&1 || echo "blueprint $bp: failed (may already be applied)"
done

{
  cat <<PY
CLIENT_ID = """$AUTHENTIK_CLIENT_ID"""
CLIENT_SECRET = """$AUTHENTIK_CLIENT_SECRET"""
TEAM_PW = """$SHOWROOM_TEST_TEAM_PASSWORD"""
CLIENT_PW = """$SHOWROOM_TEST_CLIENT_PASSWORD"""
APP_URL = """$APP_URL"""
PY
  cat <<'PY'
from authentik.core.models import Application, Group, User
from authentik.crypto.models import CertificateKeyPair
from authentik.flows.models import Flow
from authentik.stages.password.models import PasswordDevice
from authentik.providers.oauth2.models import GrantType, OAuth2Provider, RedirectURI, RedirectURIMatchingMode, ScopeMapping

group, _ = Group.objects.get_or_create(name="showroom-team")
for email, name, pw, team in [
    ("team@showroom.test", "Delivery team", TEAM_PW, True),
    ("client@example.test", "Sam Client", CLIENT_PW, False),
]:
    u, _ = User.objects.get_or_create(username=email, defaults={"email": email, "name": name})
    u.email, u.name, u.is_active = email, name, True
    u.save()
    PasswordDevice.set_password(u, pw)
    if team:
        u.groups.add(group)

key = CertificateKeyPair.objects.filter(name="authentik Self-signed Certificate").first()
provider, _ = OAuth2Provider.objects.update_or_create(
    name="showroom",
    defaults=dict(
        client_type="confidential",
        client_id=CLIENT_ID,
        client_secret=CLIENT_SECRET,
        authorization_flow=Flow.objects.get(slug="default-provider-authorization-implicit-consent"),
        invalidation_flow=Flow.objects.get(slug="default-provider-invalidation-flow"),
        signing_key=key,
        grant_types=[GrantType.AUTHORIZATION_CODE, GrantType.REFRESH_TOKEN],
        redirect_uris=[RedirectURI(RedirectURIMatchingMode.STRICT, f"{APP_URL}/auth/callback")],
    ),
)
provider.property_mappings.set(ScopeMapping.objects.filter(scope_name__in=["openid", "email", "profile"], managed__startswith="goauthentik.io/providers/oauth2/scope-"))
Application.objects.update_or_create(slug="showroom", defaults=dict(name="Showroom", provider=provider))
print("authentik ready:", Flow.objects.count(), "flows,", provider.property_mappings.count(), "scopes")
PY
} | kubectl exec -i -n "$NS" deploy/authentik -- ak shell 2>&1 | grep -E "authentik ready|Error|Traceback|line [0-9]" || true
