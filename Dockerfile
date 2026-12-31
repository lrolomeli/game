# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# 1) Build: cliente Vite (apps/client/dist) + servidor tsup (apps/server/dist)
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV npm_config_update_notifier=false \
    npm_config_fund=false \
    npm_config_audit=false

# Manifiestos primero para aprovechar la caché de capas en `npm ci`.
COPY package.json package-lock.json ./
COPY apps/client/package.json apps/client/package.json
COPY apps/server/package.json apps/server/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci

COPY tsconfig.json ./
COPY packages ./packages
COPY apps ./apps
RUN npm run build

# ---------------------------------------------------------------------------
# 2) Runtime: Node + solo dependencias de producción + dist de cliente/servidor
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DB_PATH=/data/game.sqlite \
    npm_config_update_notifier=false \
    npm_config_fund=false \
    npm_config_audit=false

COPY package.json package-lock.json ./
COPY apps/client/package.json apps/client/package.json
COPY apps/server/package.json apps/server/package.json
COPY packages/shared/package.json packages/shared/package.json
# Sólo dependencias de producción del servidor (`ws`); el cliente ya va compilado.
RUN npm ci --omit=dev --workspace @game/server --include-workspace-root=false --ignore-scripts && npm cache clean --force

# El servidor busca el cliente en `../../client/dist` respecto a `apps/server/dist`.
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/client/dist ./apps/client/dist

RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "apps/server/dist/index.js"]
