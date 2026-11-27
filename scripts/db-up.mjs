import { spawnSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import process from "node:process"
import { createInterface } from "node:readline/promises"
import { Writable } from "node:stream"
import { fileURLToPath } from "node:url"

const root = resolve(fileURLToPath(new URL("..", import.meta.url)))
const envPath = resolve(root, ".env")

function envValue(content, key) {
  return content.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1]
}

function setEnvValue(content, key, value) {
  const line = `${key}=${value}`
  const pattern = new RegExp(`^${key}=.*$`, "m")
  return pattern.test(content)
    ? content.replace(pattern, line)
    : `${content.trimEnd()}\n${line}\n`
}

function databaseUrl(content) {
  const value = envValue(content, "DATABASE_URL")
  if (!value) throw new Error(".env needs a DATABASE_URL. Run pnpm new first.")
  return new URL(value)
}

function validIdentifier(value) {
  return /^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(value) && value.length <= 63
}

function validate({ database, username, password }) {
  if (!validIdentifier(database))
    throw new Error("Database name must use 1–63 letters, numbers, _ or -.")
  if (!validIdentifier(username))
    throw new Error("Database username must use 1–63 letters, numbers, _ or -.")
  if (!password || /[\r\n]/.test(password))
    throw new Error(
      "Database password must be nonempty and contain no newline."
    )
}

export function configureDatabase(content, credentials) {
  validate(credentials)
  const url = databaseUrl(content)
  const port = envValue(content, "POSTGRES_PORT") ?? url.port ?? "5432"
  url.username = credentials.username
  url.password = encodeURIComponent(credentials.password)
  url.pathname = `/${credentials.database}`
  url.port = port
  return setEnvValue(content, "DATABASE_URL", url.toString())
}

async function readPassword(prompt) {
  const silentOutput = new Writable({
    write(_chunk, _encoding, callback) {
      callback()
    },
  })
  const rl = createInterface({
    input: process.stdin,
    output: silentOutput,
    terminal: true,
  })
  process.stdout.write(prompt)
  try {
    return await rl.question("")
  } finally {
    rl.close()
    process.stdout.write("\n")
  }
}

async function promptCredentials(content) {
  const owner = databaseUrl(content)
  const defaults = {
    database: decodeURIComponent(owner.pathname.slice(1)),
    username: decodeURIComponent(owner.username),
    password: decodeURIComponent(owner.password),
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  let database
  let username
  try {
    database =
      (await rl.question(`Database name (${defaults.database}): `)).trim() ||
      defaults.database
    username =
      (
        await rl.question(`Database username (${defaults.username}): `)
      ).trim() || defaults.username
  } finally {
    rl.close()
  }
  const enteredPassword = await readPassword(
    `Database password (${defaults.password ? "Enter to keep current" : "required"}): `
  )
  const credentials = {
    database,
    username,
    password: enteredPassword || defaults.password,
  }
  validate(credentials)
  return credentials
}

function docker(args, env) {
  const result = spawnSync("docker", ["compose", ...args], {
    cwd: root,
    stdio: "inherit",
    env,
  })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw new Error(`docker compose ${args.join(" ")} failed.`)
}

function assertCredentialsCanInitialize(content, credentials, env) {
  const owner = databaseUrl(content)
  const current = {
    database: decodeURIComponent(owner.pathname.slice(1)),
    username: decodeURIComponent(owner.username),
    password: decodeURIComponent(owner.password),
  }
  if (Object.keys(current).every((key) => current[key] === credentials[key]))
    return

  const config = spawnSync(
    "docker",
    ["compose", "config", "--format", "json"],
    {
      cwd: root,
      encoding: "utf8",
      env,
    }
  )
  if (config.error) throw config.error
  if (config.status !== 0)
    throw new Error("Cannot inspect Docker Compose configuration.")
  const volume = JSON.parse(config.stdout).volumes?.postgres_data?.name
  if (!volume) throw new Error("Cannot identify the PostgreSQL data volume.")
  const inspect = spawnSync("docker", ["volume", "inspect", volume], {
    cwd: root,
    encoding: "utf8",
    env,
  })
  if (inspect.error) throw inspect.error
  if (inspect.status === 0)
    throw new Error(
      "The PostgreSQL data volume already exists. Keep its current database name, username, and password, or remove the volume after backing up its data."
    )
  if (!inspect.stderr.toLowerCase().includes("no such volume"))
    throw new Error("Cannot inspect the PostgreSQL data volume.")
}

async function main() {
  if (!existsSync(envPath))
    throw new Error(".env is missing. Run pnpm new first.")
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error("db:up needs an interactive terminal for database prompts.")
  const content = readFileSync(envPath, "utf8")
  const credentials = await promptCredentials(content)
  const next = configureDatabase(content, credentials)
  const env = {
    ...process.env,
    POSTGRES_DB: credentials.database,
    POSTGRES_USER: credentials.username,
    POSTGRES_PASSWORD: credentials.password,
    POSTGRES_PORT:
      envValue(content, "POSTGRES_PORT") ?? databaseUrl(content).port ?? "5432",
  }
  assertCredentialsCanInitialize(content, credentials, env)
  docker(["up", "-d", "--wait", "postgres"], env)
  if (next !== content) writeFileSync(envPath, next)
  console.log("Database connection saved to .env.")
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main()
  } catch (error) {
    console.error(`\n✗ ${error.message}\n`)
    process.exitCode = 1
  }
}
