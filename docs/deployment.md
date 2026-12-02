# Deployment

The web app runs at `http://localhost:3000` and proxies `/api` to the API during development. In production, serve `apps/web/dist` with an `index.html` fallback. Proxy `/api` to the API, or set `VITE_API_URL` to the public API origin when building the web app and set `WEB_ORIGIN` to the web origin in the API environment.

## Docker Compose (production)

`compose.yaml` exposes the SPA on host **13000** and the API on host **13001**. Put TLS in front of those ports (for example terminate HTTPS for `https://digital-library.etdevs.et` and forward to `127.0.0.1:13000`). Nginx in the web container proxies `/api` to the API so the browser stays on one origin.

1. Copy `.env.production.example` to `.env` on the host and set secrets plus `WEB_ORIGIN` / `BETTER_AUTH_URL` to `https://digital-library.etdevs.et`. The API container builds `DATABASE_URL` against the `postgres` service automatically.
2. Start Postgres + app (MinIO is optional — see below):

```bash
docker compose --profile app up -d --build
```

3. Run migrations once against the Compose database:

```bash
docker compose --profile app run --rm -w /app/libs/db api node dist/migrate.js
```

Local development can keep using `docker compose up -d` (Postgres only) without the `app` profile. The reverse proxy in front of the host should send `https://digital-library.etdevs.et` traffic to `127.0.0.1:13000` (web); leave `13001` for direct API access or health checks if needed.

### Object storage

Default production Compose uses `STORAGE_DRIVER=memory` so the stack starts when Docker cannot pull `minio/minio`. For durable media uploads either:

- Point `STORAGE_DRIVER=s3` and `S3_*` at real object storage, or
- Start bundled MinIO: `docker compose --profile app --profile minio up -d --build` and set `STORAGE_DRIVER=s3` with `S3_ENDPOINT=http://minio:9000`.

## Rate limiting

Nest API routes allow 100 requests per minute per client IP and endpoint, then return HTTP 429 with `Retry-After`. Health and metrics probes are exempt. Better Auth applies its own rate limits to `/api/v1/auth` in every environment, including development.

Both limiters use in-memory storage, so each API instance tracks its own limits; use shared storage or an edge rate limiter when running multiple instances. The API uses Express's direct client IP by default. Configure a trusted proxy before relying on per-client limits behind a reverse proxy.

## Observability

See [observability](observability.md) for logs and metrics.
