# Deployment

The web app runs at `http://localhost:3000` and proxies `/api` to the API during development. In production, serve `apps/web/dist` with an `index.html` fallback. Proxy `/api` to the API, or set `VITE_API_URL` to the public API origin when building the web app and set `WEB_ORIGIN` to the web origin in the API environment.

## Docker Compose (production)

`compose.yaml` exposes the SPA on host **13000** and the API on host **13001**. Put TLS in front of those ports (for example terminate HTTPS for `https://digital-library.etdevs.et` and forward to `127.0.0.1:13000`). Nginx in the web container proxies `/api` to the API so the browser stays on one origin.

Works with Dokploy’s default command (`docker compose up -d --build --remove-orphans`): `postgres`, `api`, and `web` all start. MinIO stays behind `--profile minio`.

1. Set the Dokploy / host `.env` from `.env.production.example` with secrets and `WEB_ORIGIN` / `BETTER_AUTH_URL` = `https://digital-library.etdevs.et`. The API container builds `DATABASE_URL` against the `postgres` service automatically (hostname must be `postgres`, not `ostgres` / `localhost`).
2. Deploy / start:

```bash
docker compose up -d --build
```

3. Run migrations once against the Compose database:

```bash
docker compose run --rm -w /app/libs/db api node dist/migrate.js
```

For local Postgres only (no API/web images): `docker compose up -d postgres`. Point the reverse proxy for `https://digital-library.etdevs.et` at host **13000** (web). Dokploy domain routing should target the **web** service / port 13000 (or container port 80).

Harbor / registry login warnings from Dokploy are separate from this Compose file — fix registry credentials in Dokploy if you push/pull private images. This app builds from the Git context, so a Harbor auth failure often does not block the compose build.

### Login returns Unauthorized after seed

1. Inside the **api** container, confirm public origin env (no trailing slash):

```bash
echo "$WEB_ORIGIN"
echo "$BETTER_AUTH_URL"
```

Both must be exactly `https://digital-library.etdevs.et`. If not, fix Dokploy env and recreate the api service.

2. Demo credentials: `demo@example.com` / `demo-password`. If seed printed `Seed user already exists`, the password was not reset — delete that user row or use the password from the first successful create.

3. Dokploy domain must route to the **web** service (port 80), not the api port alone.

### Object storage

Default production Compose uses `STORAGE_DRIVER=memory` so the stack starts when Docker cannot pull `minio/minio`. For durable media uploads either:

- Point `STORAGE_DRIVER=s3` and `S3_*` at real object storage, or
- Start bundled MinIO: `docker compose --profile minio up -d` together with the app, and set `STORAGE_DRIVER=s3` with `S3_ENDPOINT=http://minio:9000`.

## Rate limiting

Nest API routes allow 100 requests per minute per client IP and endpoint, then return HTTP 429 with `Retry-After`. Health and metrics probes are exempt. Better Auth applies its own rate limits to `/api/v1/auth` in every environment, including development.

Both limiters use in-memory storage, so each API instance tracks its own limits; use shared storage or an edge rate limiter when running multiple instances. The API uses Express's direct client IP by default. Configure a trusted proxy before relying on per-client limits behind a reverse proxy.

## Observability

See [observability](observability.md) for logs and metrics.
