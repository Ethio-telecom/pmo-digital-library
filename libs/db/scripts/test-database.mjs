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

/** Integration files that need a real HTTP boundary and a migrated database. */
const INTEGRATION_FILES = [
  "test/permissions.integration.test.ts",
  "test/security.integration.test.ts",
  "test/learning.integration.test.ts",
  "test/courses.integration.test.ts",
  "test/enrollments.integration.test.ts",
  "test/enrollment-modes.integration.test.ts",
  "test/assessments.integration.test.ts",
  "test/assignments.integration.test.ts",
  "test/learning-progress.integration.test.ts",
  "test/media.integration.test.ts",
  "test/library-s1.integration.test.ts",
  "test/library-s2.integration.test.ts",
  "test/video.integration.test.ts",
  "test/video-progress.integration.test.ts",
  "test/certificates.integration.test.ts",
  "test/departments.integration.test.ts",
  "test/audit.integration.test.ts",
  "test/notifications.integration.test.ts",
  "test/product-notifications.integration.test.ts",
]

function databaseEnv(databaseUrl) {
  return {
    ...process.env,
    DATABASE_URL: databaseUrl,
    // Keep integration tests hermetic: never require MinIO/S3.
    STORAGE_DRIVER: "memory",
    MAIL_DRIVER: "memory",
    PERMISSION_INTEGRATION_TEST: "1",
    AUDIT_INTEGRATION_TEST: "1",
    NOTIFICATION_INTEGRATION_TEST: "1",
    BETTER_AUTH_SECRET: "integration-test-secret-at-least-32-characters",
    BETTER_AUTH_URL: "http://localhost:4000",
    WEB_ORIGIN: "http://localhost:3000",
    API_URL: "http://localhost:4000",
    PORT: "4000",
  }
}

/**
 * Creates and migrates a fresh database for one isolated run. Each integration
 * file (and the e2e suite) gets its own database so tests that assert complete
 * dashboard totals or seed fixed fixtures never see another file's leftovers.
 */
async function withMigratedDatabase(callback) {
  const database = `learning-management-syste_test_${randomUUID().replaceAll("-", "")}`
  await admin.query(`CREATE DATABASE "${database}"`)
  const scopedUrl = new URL(raw)
  scopedUrl.pathname = `/${database}`
  const pool = new Pool({ connectionString: scopedUrl.toString() })
  try {
    await migrateDatabase(pool)
  } finally {
    await pool.end()
  }
  try {
    return await callback(scopedUrl.toString())
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`)
  }
}

try {
  if (mode === "e2e") {
    process.exitCode = await withMigratedDatabase(async (databaseUrl) => {
      const e2eEnv = {
        ...databaseEnv(databaseUrl),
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
      return await run(
        process.execPath,
        ["node_modules/playwright/cli.js", "test"],
        e2eEnv,
        "apps/web"
      )
    })
  } else {
    let failed = 0
    for (const file of INTEGRATION_FILES) {
      const code = await withMigratedDatabase((databaseUrl) =>
        run(
          process.execPath,
          ["--import", "tsx", "--test", file],
          databaseEnv(databaseUrl),
          "apps/api"
        )
      )
      if (code !== 0) failed += 1
    }
    process.exitCode = failed > 0 ? 1 : 0
  }
} finally {
  await admin.end()
}
