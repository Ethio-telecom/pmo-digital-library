import { resolve } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"
import { defineConfig } from "drizzle-kit"

try {
  process.loadEnvFile(
    resolve(fileURLToPath(new URL("../../.env", import.meta.url)))
  )
} catch {
  // Environment may already be provided by the process.
}

export default defineConfig({
  schema: "./src/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
})
