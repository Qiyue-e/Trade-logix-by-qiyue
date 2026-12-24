# Satu image untuk API, worker, dan migrasi. Perintahnya dipilih di compose.yaml.
FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
COPY packages/domain/package.json packages/domain/
RUN pnpm install --frozen-lockfile --filter "@tradelogix/api..." --filter "@tradelogix/worker..."
COPY packages packages
COPY apps/api apps/api
COPY apps/worker apps/worker
COPY scripts/grant-admin.ts scripts/reapply-deletions.ts scripts/
RUN pnpm --filter @tradelogix/db generate && mkdir -p /data/storage /data/mail && chown -R node:node /data
ENV NODE_ENV=production TSX_TSCONFIG_PATH=/app/tsconfig.json PRIVATE_STORAGE_DIR=/data/storage MAIL_DIR=/data/mail
USER node
WORKDIR /app/apps/api
CMD ["node", "--import", "tsx", "src/main.ts"]
