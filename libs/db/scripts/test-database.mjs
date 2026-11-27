import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { Pool } from "pg"
import { migrateDatabase } from "../dist/migrations.js"

const mode = process.argv[2] ?? "integration"
if (mode !== "integration" && mode !== "e2e")
  throw new Error(`Unknown test mode: ${mode}`)

function run(command, args, env, cwd = ".") {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: "inherit" })
    child.on("error", reject)
    child.on("exit", (status) => resolve(status ?? 1))
  })
}

const raw = process.env.TEST_DATABASE_URL
if (!raw)
  throw new Error(
    "TEST_DATABASE_URL must identify a dedicated test PostgreSQL server/database; DATABASE_URL is never used."
  )
const url = new URL(raw)
if (!url.pathname.endsWith("_test"))
  throw new Error("TEST_DATABASE_URL database name must end in _test")
const admin = new Pool({ connectionString: raw })
const database = `learning-management-syste_test_${randomUUID().replaceAll("-", "")}`
try {
  await admin.query(`CREATE DATABASE "${database}"`)
  url.pathname = `/${database}`
  const pool = new Pool({ connectionString: url.toString() })
  try {
    await migrateDatabase(pool)
  } finally {
    await pool.end()
  }
  const env = {
    ...process.env,
    DATABASE_URL: url.toString(),
    PERMISSION_INTEGRATION_TEST: "1",
    AUDIT_INTEGRATION_TEST: "1",
    NOTIFICATION_INTEGRATION_TEST: "1",
    BETTER_AUTH_SECRET: "integration-test-secret-at-least-32-characters",
    BETTER_AUTH_URL: "http://localhost:4000",
    WEB_ORIGIN: "http://localhost:3000",
    API_URL: "http://localhost:4000",
    PORT: "4000",
  }
  if (mode === "e2e") {
    const e2eEnv = {
      ...env,
      ALLOW_DEMO_SEED: "true",
      NODE_ENV: "test",
      VITE_API_URL: "http://localhost:3000",
      SEED_USER_NAME: "Demo User",
      SEED_USER_EMAIL: "demo@example.com",
      SEED_USER_PASSWORD: "demo-password",
      SEED_MEMBER_NAME: "Regular User",
      SEED_MEMBER_EMAIL: "user@example.com",
      SEED_MEMBER_PASSWORD: "user-password",
    }
    const seedCode = await run(
      process.execPath,
      ["dist/seed.js"],
      e2eEnv,
      "apps/api"
    )
    if (seedCode !== 0)
      throw new Error(`Demo seed failed with exit code ${seedCode}`)
    process.exitCode = await run(
      process.execPath,
      ["node_modules/playwright/cli.js", "test"],
      e2eEnv,
      "apps/web"
    )
  } else {
    process.exitCode = await run(
      process.execPath,
      [
        "--import",
        "tsx",
        "--test",
        "--test-concurrency=1",
        "test/permissions.integration.test.ts",
        "test/security.integration.test.ts",
        "test/learning.integration.test.ts",
        "test/courses.integration.test.ts",
        "test/enrollments.integration.test.ts",
        "test/learning-progress.integration.test.ts",
        "test/certificates.integration.test.ts",
        "test/audit.integration.test.ts",
        "test/notifications.integration.test.ts",
      ],
      env,
      "apps/api"
    )
  }
} finally {
  await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`)
  await admin.end()
}
