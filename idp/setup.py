"""Showroom's OIDC app, team group, seeded test accounts, client invites and Google sign-in.

Idempotent; run by start.sh on every start, so a changed Kilter secret takes effect on restart.
"""
import os
import time

from authentik.brands.models import Brand
from authentik.core.models import Application, Group, Token, TokenIntents, User, UserTypes
from authentik.crypto.models import CertificateKeyPair
from authentik.flows.models import Flow, FlowStageBinding, Stage
from authentik.providers.oauth2.models import GrantType, OAuth2Provider, RedirectURI, RedirectURIMatchingMode, ScopeMapping
from authentik.policies.expression.models import ExpressionPolicy
from authentik.policies.models import PolicyBinding
from authentik.rbac.models import Role
from authentik.sources.oauth.models import OAuthSource
from authentik.stages.identification.models import IdentificationStage
from authentik.stages.password.models import PasswordDevice

NEEDED = ["default-authentication-flow", "default-provider-authorization-implicit-consent", "default-provider-invalidation-flow", "default-password-change", "default-source-authentication"]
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

# One-time links for invited clients: a flow that asks for a password, saves it and signs them in.
# It only ever acts on the person a link was made for; nobody can create an account through it.
recovery, _ = Flow.objects.update_or_create(
    slug="showroom-set-password",
    defaults=dict(name="Set your password", title="Choose a password for Showroom", designation="recovery", authentication="none"),
)
for order, stage in enumerate(["default-password-change-prompt", "default-password-change-write", "default-authentication-login"]):
    FlowStageBinding.objects.update_or_create(target=recovery, order=order, defaults=dict(stage=Stage.objects.get(name=stage)))
Brand.objects.filter(default=True).update(flow_recovery=recovery)
# Without this, a used or expired link would show a password form that leads nowhere.
only_link, _ = ExpressionPolicy.objects.update_or_create(
    name="showroom-link-only",
    defaults=dict(
        expression="""if request.context.get("pending_user"):
    return True
ak_message("This link was already used or has expired. Ask the team for a new one.")
return False"""
    ),
)
PolicyBinding.objects.update_or_create(target=recovery, policy=only_link, defaults=dict(order=0))

# The app invites clients with this service account. It may add people, look them up and make a
# one-time link, and nothing else (no groups, no settings, no deletes).
if os.environ.get("AUTHENTIK_API_TOKEN"):
    role, _ = Role.objects.get_or_create(name="showroom-invites")
    role.assign_perms(["authentik_core.add_user", "authentik_core.view_user", "authentik_core.reset_user_password"])
    bot, _ = User.objects.get_or_create(
        username="showroom-invites", defaults=dict(name="Showroom invites", type=UserTypes.SERVICE_ACCOUNT, path="service")
    )
    bot.roles.add(role)
    Token.objects.update_or_create(
        identifier="showroom-invites",
        defaults=dict(user=bot, key=os.environ["AUTHENTIK_API_TOKEN"], intent=TokenIntents.INTENT_API, expiring=False),
    )
    print("idp: client invites ready")

# Google, only when both values exist. It signs in people who already have an account here with the
# same email (invited clients, the team); with no enrollment flow, a stranger's Google account is refused.
google_id, google_secret = os.environ.get("GOOGLE_CLIENT_ID"), os.environ.get("GOOGLE_CLIENT_SECRET")
identification = IdentificationStage.objects.get(name="default-authentication-identification")
if google_id and google_secret:
    google, _ = OAuthSource.objects.update_or_create(
        slug="google",
        defaults=dict(
            name="Google",
            provider_type="google",
            consumer_key=google_id,
            consumer_secret=google_secret,
            enabled=True,
            user_matching_mode="email_link",
            authentication_flow=Flow.objects.get(slug="default-source-authentication"),
            enrollment_flow=None,
        ),
    )
    identification.sources.add(google)
    print(f"idp: Google sign-in on, redirect {app_url}/source/oauth/callback/google/")
else:
    for google in OAuthSource.objects.filter(slug="google"):
        identification.sources.remove(google)
        google.enabled = False
        google.save()
    print("idp: Google sign-in off (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not both set)")
