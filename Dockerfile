# syntax=docker/dockerfile:1
#
# 1930-Tez — single-container deployment.
#
# One HTTP port (8080), one named volume (/data), non-root runtime.
# Pinned Node 22 LTS (Jod) on Debian bookworm-slim (glibc, multi-arch amd64/arm64),
# so the same Dockerfile builds natively on Windows, Intel Macs, and Apple Silicon.
# No architecture-specific native dependency is committed: optional binaries for the
# build platform are resolved by `npm ci` inside the container from package-lock.json.
#
# Run:  docker compose up --build      ->  http://localhost:8080
# Keys: none required. The deterministic fallback extractor runs with no GEMINI_API_KEY.

ARG NODE_VERSION=22.23.5

# ---------------------------------------------------------------- builder ----
FROM node:${NODE_VERSION}-bookworm-slim AS builder

WORKDIR /app

ENV npm_config_update_notifier=false \
    npm_config_fund=false \
    npm_config_audit=false

# Manifests first: dependency layer is cached until the lockfile changes.
# `npm ci` needs every workspace manifest because package.json declares workspaces.
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

# --ignore-scripts keeps dependency install script-free. Vite/esbuild/rollup/
# lightningcss ship their platform binaries as optional dependencies, so the
# install stays pure JS + prebuilt binaries; the probes below fail the build early
# if that ever stops being true.
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --no-audit --no-fund \
 && node --input-type=module -e "const e = await import('esbuild'); await import('rollup'); console.log('native build tools ok: esbuild', e.version)"

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/server apps/server
COPY apps/web apps/web

# shared -> server -> web, then drop devDependencies so only runtime code ships.
RUN npm run build \
 && npm prune --omit=dev --no-audit --no-fund \
 && test -f packages/shared/dist/index.js \
 && test -f apps/server/dist/index.js \
 && test -f apps/web/dist/index.html

# ---------------------------------------------------------------- runtime ----
FROM node:${NODE_VERSION}-bookworm-slim AS runtime

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    GEMINI_MODEL=gemini-3.8-flash

WORKDIR /app

# node_modules first (largest, changes least often). Workspace links are preserved
# because the workspace folders below exist in the final image.
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder --chown=node:node /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder --chown=node:node /app/apps/server/package.json ./apps/server/package.json
COPY --from=builder --chown=node:node /app/apps/server/dist ./apps/server/dist
COPY --from=builder --chown=node:node /app/apps/web/dist ./apps/web/dist

# Named volume mount point. Ownership is copied into a fresh volume, so the
# non-root user can write /data/state.json.
RUN mkdir -p /data \
 && chown node:node /data \
 && chmod 700 /data

USER node

EXPOSE 8080

# No curl in the image: Node 22 has global fetch.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || '8080') + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/server/dist/index.js"]
