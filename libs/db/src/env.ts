import { existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"
import { z } from "zod"

function loadRootEnv(metaUrl: string) {
  let dir = dirname(fileURLToPath(metaUrl))

  for (let i = 0; i < 6; i++) {
    const envPath = resolve(dir, ".env")
    if (existsSync(envPath)) {
      process.loadEnvFile(envPath)
      return
    }
    dir = resolve(dir, "..")
  }
}

loadRootEnv(import.meta.url)

export const env = z
  .object({
    DATABASE_URL: z.string().min(1),
  })
  .parse(process.env)
