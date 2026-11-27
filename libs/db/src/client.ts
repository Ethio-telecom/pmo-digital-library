import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import { env } from "./env.js"
import * as schema from "./schema.js"

const pool = new Pool({
  connectionString: env.DATABASE_URL,
})

export const db = drizzle({ client: pool, schema })

export async function closeDb() {
  await pool.end()
}

export type Database = typeof db
