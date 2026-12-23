# The public proxy: Caddy with Alpine's security fixes that the pinned base image doesn't have yet
# (Trivy in CI fails on fixed HIGH/CRITICAL findings; docs/security.md). The Caddyfile is mounted.
FROM caddy:2.11@sha256:ba5419d52b77fc3e52d78418342ed27f009d9d36dbae790d12a5dfbbde1b4ab7
RUN apk upgrade --no-cache
