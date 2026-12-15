# Showroom's own Bifrost, the image Kilter's catalog pins. A deployed `kilter add bifrost` binds the
# cluster's shared gateway, whose provider keys belong to its operator; this one uses the project's
# ANTHROPIC_API_KEY, and answers only to BIFROST_API_KEY. See docs/decisions.md.
FROM maximhq/bifrost:v2.3.0
COPY --chown=1000:0 config.json /app/data/config.json
ENV APP_PORT=8080 APP_HOST=0.0.0.0
EXPOSE 8080
