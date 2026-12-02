# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable

FROM base AS prune
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm exec turbo prune @et/api --docker

FROM base AS deps
COPY --from=prune /app/out/json/ .
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY --from=prune /app/out/full/ .
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/libs/db/node_modules ./libs/db/node_modules
COPY --from=deps /app/libs/contracts/node_modules ./libs/contracts/node_modules
COPY --from=deps /app/libs/authz/node_modules ./libs/authz/node_modules
RUN pnpm exec turbo run build --filter=@et/api

FROM base AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app .
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "dist/main.js"]
