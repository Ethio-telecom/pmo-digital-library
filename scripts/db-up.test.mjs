import assert from "node:assert/strict"
import { test } from "node:test"
import { configureDatabase } from "./db-up.mjs"

test("local database credentials update the application connection", () => {
  const content =
    "DATABASE_URL=postgres://et:et@localhost:5432/et\nPOSTGRES_PORT=15432\nOTHER=value\n"
  const next = configureDatabase(content, {
    database: "sales-workforce-management",
    username: "sales_admin",
    password: "new:%@/#$password",
  })
  const url = new URL(next.match(/^DATABASE_URL=(.+)$/m)?.[1])
  assert.equal(url.pathname, "/sales-workforce-management")
  assert.equal(decodeURIComponent(url.username), "sales_admin")
  assert.equal(decodeURIComponent(url.password), "new:%@/#$password")
  assert.equal(url.port, "15432")
  assert.match(next, /^OTHER=value$/m)
})

test("database setup rejects invalid identifiers and empty passwords", () => {
  const content = "DATABASE_URL=postgres://et:et@localhost:5432/et\n"
  assert.throws(
    () =>
      configureDatabase(content, {
        database: "bad/name",
        username: "owner",
        password: "secret",
      }),
    /Database name/
  )
  assert.throws(
    () =>
      configureDatabase(content, {
        database: "app",
        username: "owner",
        password: "",
      }),
    /Database password/
  )
})
