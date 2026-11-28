import "reflect-metadata"

import assert from "node:assert/strict"
import { test } from "node:test"

import { AppModule } from "../src/app.module.js"
// feature:apiDocs:start
import { configureOpenApi } from "../src/http/openapi.js"
// feature:apiDocs:end
import { startApp } from "./start-app.js"

test("API routes use the v1 URI prefix", async () => {
  const { app, base } = await startApp(AppModule)

  try {
    const users = await fetch(`${base}/api/v1/users`)
    assert.equal(users.status, 401)
    assert.equal((await fetch(`${base}/api/users`)).status, 404)

    const auth = await fetch(`${base}/api/v1/auth/get-session`)
    assert.equal(auth.status, 200, await auth.text())
    assert.equal((await fetch(`${base}/api/auth/get-session`)).status, 404)
  } finally {
    await app.close()
  }
})

// feature:apiDocs:start
test("API documentation is served at /openapi.json and /docs", async () => {
  const { app, base } = await startApp(AppModule, configureOpenApi)

  try {
    const specification = await fetch(`${base}/openapi.json`)
    assert.equal(specification.status, 200)
    const document = (await specification.json()) as {
      paths: Record<string, unknown>
    }
    assert.ok(document.paths["/api/v1/users"])
    assert.ok(!document.paths["/api/users"])
    assert.ok(
      Object.keys(document.paths).every(
        (path) =>
          path.startsWith("/api/v1/") ||
          path === "/health" ||
          path === "/metrics"
      )
    )

    const reference = await fetch(`${base}/docs`)
    assert.equal(reference.status, 200)
    assert.match(await reference.text(), /openapi\.json/)
  } finally {
    await app.close()
  }
})
// feature:apiDocs:end
