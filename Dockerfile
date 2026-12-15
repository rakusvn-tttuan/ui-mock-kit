# syntax=docker/dockerfile:1
# mock-kit in one container: HTTP API for agents (8790) + the built site behind the password middleware (8787).
# Pages live in the page store (default SQLite on the /app/data volume); the container can rebuild them.
#   docker compose up --build            (see docker-compose.yml)
FROM node:24-slim AS deps
WORKDIR /app
RUN npm install -g pnpm@12.21.0 --no-audit --no-fund
COPY package.json pnpm-lock.yaml ./
# Networks with TLS inspection: pass the proxy's CA as a build secret (compose does it from NODE_EXTRA_CA_CERTS):
#   docker build --secret id=ca,src="$NODE_EXTRA_CA_CERTS" -t mock-kit .
RUN --mount=type=secret,id=ca     if grep -qs 'BEGIN CERTIFICATE' /run/secrets/ca; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi;     pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm run check && pnpm test && pnpm run build

# The runtime keeps source + node_modules: the API rebuilds pages with Astro inside the container.
FROM node:24-slim
WORKDIR /app
ENV PAGE_STORE=sqlite \
    SQLITE_FILE=/app/data/mock-kit.db \
    MOCKKIT_API_HOST=0.0.0.0 \
    MOCKKIT_API_PORT=8790 \
    PORT=8787 \
    ASTRO_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app /app
# /app itself too: a full site build goes to /app/.dist-next and is swapped with /app/dist (mcp/pages.ts buildPages).
RUN mkdir -p /app/data /app/out /app/.pglite && chown node:node /app /app/data /app/out /app/.pglite /app/public/tasks
USER node
EXPOSE 8787 8790
VOLUME ["/app/data", "/app/.pglite", "/app/public/tasks"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s \
  CMD node -e "fetch('http://127.0.0.1:8790/api/catalog',{headers:{authorization:'Bearer '+(process.env.MOCKKIT_API_TOKEN||'')}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "scripts/docker-start.ts"]
