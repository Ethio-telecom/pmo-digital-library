# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable

FROM base AS prune
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm exec turbo prune @et/web --docker

FROM base AS deps
COPY --from=prune /app/out/json/ .
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY --from=prune /app/out/full/ .
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/web/node_modules ./apps/web/node_modules
COPY --from=deps /app/libs/contracts/node_modules ./libs/contracts/node_modules
# Empty VITE_API_URL → browser calls same-origin /api (nginx proxies to the API).
ENV VITE_API_URL=
RUN pnpm exec turbo run build --filter=@et/web

FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
