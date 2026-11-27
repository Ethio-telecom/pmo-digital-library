import { sql } from "drizzle-orm"
import type { Database } from "./client.js"
export type DatabaseTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0]
/** Shared by every role and permission assignment writer, including auth hooks. */
export async function lockRoleAssignments(tx: DatabaseTransaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(730214)`)
}
