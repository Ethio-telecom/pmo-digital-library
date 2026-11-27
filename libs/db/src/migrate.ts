import { Pool } from "pg"
import { env } from "./env.js"
import { migrateDatabase } from "./migrations.js"

const pool = new Pool({
  connectionString: env.DATABASE_URL,
})
try {
  await migrateDatabase(pool)
} finally {
  await pool.end()
}
