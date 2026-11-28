import assert from "node:assert/strict"
import { test } from "node:test"

import { AppModule } from "../src/app.module.js"
import {
  assignRoleByKey,
  ROLE_ADMIN,
  ROLE_LEARNER,
  seedRolesAndPermissions,
} from "../src/authz/permissions.js"
import { startApp } from "./start-app.js"

test("employee profile: create, uniqueness, and learner-scoped access", {
  skip: process.env.PERMISSION_INTEGRATION_TEST !== "1",
}, async () => {
  const { app, base } = await startApp(AppModule)

  async function signUp(email: string) {
    const response = await fetch(`${base}/api/v1/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        name: email,
        email,
        password: "test-password-123",
      }),
    })
    assert.equal(response.status, 200, await response.clone().text())
    const body = (await response.json()) as { user: { id: string } }
    const cookie = response.headers
      .getSetCookie()
      .map((header) => header.split(";")[0])
      .join("; ")
    assert.ok(cookie)
    return { userId: body.user.id, cookie }
  }

  function request(path: string, cookie: string, init: RequestInit = {}) {
    return fetch(`${base}${path}`, {
      ...init,
      headers: { Cookie: cookie, ...init.headers },
    })
  }

  const jsonPost = (value: unknown): RequestInit => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  })

  try {
    await seedRolesAndPermissions()

    const admin = await signUp("admin-employee@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const member = await signUp("member-employee@example.invalid")
    await assignRoleByKey(member.userId, ROLE_LEARNER)

    // Create: admin links an employee-number to the member's user account.
    const created = await request(
      "/api/v1/employees",
      admin.cookie,
      jsonPost({ employeeNumber: "EMP-001", userId: member.userId })
    )
    assert.equal(created.status, 201, await created.clone().text())
    const employeeRow = (await created.json()) as {
      id: string
      employeeNumber: string
    }
    assert.equal(employeeRow.id, member.userId)
    assert.equal(employeeRow.employeeNumber, "EMP-001")

    // Uniqueness (BR-001): a duplicate employee number is a deliberate 4xx.
    const duplicate = await request(
      "/api/v1/employees",
      admin.cookie,
      jsonPost({ employeeNumber: "EMP-001", userId: admin.userId })
    )
    assert.equal(duplicate.status, 400, await duplicate.clone().text())

    // Related data checked separately: the linked user must exist.
    const unknownUser = await request(
      "/api/v1/employees",
      admin.cookie,
      jsonPost({ employeeNumber: "EMP-999", userId: "does-not-exist" })
    )
    assert.equal(unknownUser.status, 400, await unknownUser.clone().text())

    // Admin also has an employee profile, to prove scope isolation below.
    const adminEmployee = await request(
      "/api/v1/employees",
      admin.cookie,
      jsonPost({ employeeNumber: "EMP-002", userId: admin.userId })
    )
    assert.equal(adminEmployee.status, 201, await adminEmployee.clone().text())

    // Learner reads their own profile.
    const own = await request(
      `/api/v1/employees/${member.userId}`,
      member.cookie
    )
    assert.equal(own.status, 200, await own.clone().text())

    // Learner cannot read another employee's profile (conditional scope).
    const other = await request(
      `/api/v1/employees/${admin.userId}`,
      member.cookie
    )
    assert.equal(other.status, 404, await other.clone().text())

    // Learner list is scoped to their own record.
    const list = await request("/api/v1/employees", member.cookie)
    assert.equal(list.status, 200, await list.clone().text())
    const listBody = (await list.json()) as {
      items: Array<{ id: string }>
      total: number
    }
    assert.equal(listBody.total, 1)
    assert.equal(listBody.items[0]?.id, member.userId)

    // Learner cannot create employees.
    const deniedCreate = await request(
      "/api/v1/employees",
      member.cookie,
      jsonPost({ employeeNumber: "EMP-003", userId: member.userId })
    )
    assert.equal(deniedCreate.status, 403, await deniedCreate.clone().text())

    // An account with no role is denied entirely.
    const stranger = await signUp("stranger-employee@example.invalid")
    assert.equal(
      (await request("/api/v1/employees", stranger.cookie)).status,
      403
    )
  } finally {
    await app.close()
  }
})
