"""Showroom's OIDC app, team group and seeded test accounts. Idempotent; run by start.sh."""
import os
import time

from authentik.core.models import Application, Group, User
from authentik.crypto.models import CertificateKeyPair
from authentik.flows.models import Flow
from authentik.providers.oauth2.models import GrantType, OAuth2Provider, RedirectURI, RedirectURIMatchingMode, ScopeMapping
from authentik.stages.password.models import PasswordDevice

NEEDED = ["default-authentication-flow", "default-provider-authorization-implicit-consent", "default-provider-invalidation-flow"]
for _ in range(180):
    if Flow.objects.filter(slug__in=NEEDED).count() == len(NEEDED) and ScopeMapping.objects.filter(scope_name="email").exists():
        break
    time.sleep(5)
else:
    raise SystemExit("idp: default flows never appeared")

app_url = os.environ["APP_URL"].rstrip("/")
group, _ = Group.objects.get_or_create(name=os.environ.get("AUTHENTIK_TEAM_GROUP", "showroom-team"))
for email, name, pw_env, team in [
    ("team@showroom.test", "Delivery team", "SHOWROOM_TEST_TEAM_PASSWORD", True),
    ("client@example.test", "Sam Client", "SHOWROOM_TEST_CLIENT_PASSWORD", False),
]:
    if not os.environ.get(pw_env):
        continue
    u, _ = User.objects.get_or_create(username=email, defaults={"email": email, "name": name})
    u.email, u.name, u.is_active = email, name, True
    u.save()
    PasswordDevice.set_password(u, os.environ[pw_env])
    if team:
        u.groups.add(group)

provider, _ = OAuth2Provider.objects.update_or_create(
    name="showroom",
    defaults=dict(
        client_type="confidential",
        client_id=os.environ["AUTHENTIK_CLIENT_ID"],
        client_secret=os.environ["AUTHENTIK_CLIENT_SECRET"],
        authorization_flow=Flow.objects.get(slug="default-provider-authorization-implicit-consent"),
        invalidation_flow=Flow.objects.get(slug="default-provider-invalidation-flow"),
        signing_key=CertificateKeyPair.objects.filter(name="authentik Self-signed Certificate").first(),
        grant_types=[GrantType.AUTHORIZATION_CODE, GrantType.REFRESH_TOKEN],
        redirect_uris=[RedirectURI(RedirectURIMatchingMode.STRICT, f"{app_url}/auth/callback")],
    ),
)
provider.property_mappings.set(
    ScopeMapping.objects.filter(scope_name__in=["openid", "email", "profile"], managed__startswith="goauthentik.io/providers/oauth2/scope-")
)
Application.objects.update_or_create(slug=os.environ.get("AUTHENTIK_APP_SLUG", "showroom"), defaults=dict(name="Showroom", provider=provider))
print(f"idp: showroom app ready, redirect {app_url}/auth/callback, {provider.property_mappings.count()} scopes")
