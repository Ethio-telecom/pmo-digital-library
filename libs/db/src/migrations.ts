import { fileURLToPath } from "node:url"
import { readMigrationFiles } from "drizzle-orm/migrator"
import type { Pool } from "pg"

export const migrationFolder = fileURLToPath(
  new URL("../drizzle", import.meta.url)
)
/** Apply pending Drizzle migrations in one transaction under an advisory lock. */
export async function migrateDatabase(pool: Pool) {
  const migrations = readMigrationFiles({ migrationsFolder: migrationFolder })
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    await client.query("SELECT pg_advisory_xact_lock(730215)")
    await client.query("CREATE SCHEMA IF NOT EXISTS drizzle")
    await client.query(
      "CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)"
    )
    const applied = await client.query<{ hash: string; created_at: string }>(
      "SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at"
    )
    const known = new Set(migrations.map((migration) => migration.hash))
    if (applied.rows.some((row) => !known.has(row.hash)))
      throw new Error(
        "This database was migrated with a different migration history. Recreate it (for local Docker: `docker compose down -v`, then `pnpm db:setup`) or migrate it from its original history."
      )
    const last = Number(applied.rows.at(-1)?.created_at ?? 0)
    for (const migration of migrations) {
      if (migration.folderMillis <= last) continue
      for (const statement of migration.sql) await client.query(statement)
      await client.query(
        "INSERT INTO drizzle.__drizzle_migrations(hash, created_at) VALUES ($1, $2)",
        [migration.hash, migration.folderMillis]
      )
    }
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
}
