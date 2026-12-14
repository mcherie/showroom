# Showroom's own Authentik: the cluster runs no shared Authentik, so Showroom ships one as a
# Kilter component. Same release as kilter.yaml pinned for the dev catalog service before.
FROM ghcr.io/goauthentik/server:2026.11.0
COPY --chown=1000:1000 start.sh setup.py /showroom/
ENTRYPOINT ["dumb-init", "--", "/bin/sh", "/showroom/start.sh"]
