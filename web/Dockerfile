# syntax=docker/dockerfile:1
FROM node:26.15-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS build
WORKDIR /src
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
# "/" unless the stack serves the app under a sub-path (BASE_PATH in compose).
ARG BASE_PATH=/
# Shown in Settings › Server; the same build arg the API's image takes.
ARG VERSION=2.3.0
RUN BASE_PATH="$BASE_PATH" VITE_APP_VERSION="$VERSION" npm run build

# Static files served by a tiny Caddy; the public reverse proxy forwards non-API paths here.
FROM caddy:2.11-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/dist /srv
# Pick up Alpine security fixes the pinned base image doesn't have yet (Trivy
# in CI fails on fixed HIGH/CRITICAL findings; docs/security.md).
# Runs as a non-root user (#109). Caddy's /config and /data are its own, so it
# also works without the tmpfs mounts docker-compose.yml puts there.
RUN apk upgrade --no-cache \
    && addgroup -S -g 10001 web && adduser -S -D -H -u 10001 -G web web \
    && chown -R web:web /config /data
USER web
EXPOSE 8080
