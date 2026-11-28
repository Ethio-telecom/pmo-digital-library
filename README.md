# learning-management-system

A pnpm + Turborepo workspace for building authenticated, permission-aware products.

## What is included

- `apps/web` — React SPA with TanStack Router, Query, Form, and Table (`@et/web`)
- `apps/api` — NestJS API with the Better Auth server (`@et/api`)
- `libs/contracts` — shared request and response validation (`@et/contracts`)
- `libs/db` — Drizzle schema, client, and migrations (`@et/db`)
- `libs/authz` — CASL permissions, `@UsePermision()`, and Drizzle conditions (`@et/authz`)

Always included: accounts and sessions, roles and permissions with delegation, audit logging, logging, metrics, rate limiting, and realtime notifications. Courses, Employees, Enrollments, and Certificates form the connected LMS example to study and replace.

Optional features, each in its own folders:

- API documentation at `/openapi.json`, with a reference at `/docs` outside production <!-- feature:apiDocs -->
- English/Amharic internationalization <!-- feature:i18n -->

## Start a project

```bash
git clone https://github.com/your-org/et-starter-kit.git my-project
cd my-project
pnpm new
pnpm install
pnpm check:fix
```

`pnpm new` runs once from the repository root. It renames the project (the name defaults to the directory), picks a random PostgreSQL port, creates `.env` with a secure auth secret, and starts a fresh Git history. It asks which optional features to keep: each defaults to included. Removing a feature deletes its folders, dependencies, and every line marked `feature:<name>`; it cannot be restored from `.env`.

Skip the prompts with `pnpm new --yes` (add `--name=my-project` to rename), or script it with `node scripts/new.mjs --non-interactive --name=my-project --without=apiDocs,i18n`, using any subset.

Then follow [the new-product guide](docs/new-product.md) to add features and replace the demo domains.

## Local database

```bash
pnpm db:setup
```

This runs `pnpm db:up` (start PostgreSQL in Docker), `pnpm db:migrate`, and `pnpm db:seed`. `db:up` asks for the database name, owner, and password, keeping current values on Enter, and saves the connection to `.env`. An existing data volume keeps the credentials it was created with. If the port is taken, change `POSTGRES_PORT` and the matching port in `DATABASE_URL`.

The development seed creates two users:

```text
Admin (full access)                      demo@example.com / demo-password
User (CRUD on projects, tasks, and tags) user@example.com / user-password
```

Override `SEED_USER_*` and `SEED_MEMBER_*` in `.env` to change them; the seed leaves existing users unchanged and refuses to run when `NODE_ENV=production`. Public sign-up creates an account with no role, so an administrator must grant access.

## Commands

```bash
pnpm dev               # API and web app
pnpm dev:web           # same, filtered
pnpm dev:api
pnpm build
pnpm check             # lint and format (check:fix to apply)
pnpm typecheck
pnpm test              # unit tests
pnpm test:setup        # pnpm new and db:up scripts
pnpm test:generated    # generate projects and build them
pnpm db:generate       # new migration from the schema
```

Integration and browser tests need `TEST_DATABASE_URL` pointing at a dedicated PostgreSQL database whose name ends in `_test`. The runner creates, migrates, tests, and drops a temporary database on that server.

```bash
pnpm test:integration
pnpm --filter @et/web exec playwright install chromium   # once
pnpm test:e2e                                            # ports 3000 and 4000 must be free
```

## Plan and build with skills

Agents read [`AGENTS.md`](AGENTS.md) and the skills in `.agents/skills`. Name a skill in your request: `$to-prd` in Codex, `/to-prd` in Claude Code.

To move an existing project onto the starter kit, start with `migrate`; it produces the inventory and plan that feed the steps below.

1. `to-prd` turns a requirement document or text into `docs/product/prd.md`.
2. `scope` picks the next increment (the MVP first) and records its vertical slices in `docs/scope/scope.md`.
3. `design` writes the technical design in `docs/design/` and settles its open decisions with you.
4. `to-issues` publishes the increment and its slices as GitHub issues.
5. `implement` builds and verifies one ready slice on its own branch, or the whole increment when asked.
6. `review` runs code, security, UI/UX, and performance reviews and fixes what they confirm.
7. `pr` opens the pull request with before and after evidence.

The first three stop for your approval; `to-issues` and `pr` ask before publishing. For an ordinary feature or fix, ask for it directly.

## Guides

- [New product](docs/new-product.md) — feature file map and demo replacement checklist
- [Permissions and roles](docs/permissions.md)
- [Deployment and rate limiting](docs/deployment.md)
- [Observability](docs/observability.md)
- [Audit logging](docs/audit.md)
- [List and detail pages](apps/web/src/components/detail-page.md)
