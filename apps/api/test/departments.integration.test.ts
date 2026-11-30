import assert from "node:assert/strict"
import { test } from "node:test"
import {
  db,
  department,
  employee,
  permission,
  role,
  rolePermission,
  section,
  userRole,
} from "@et/db"
import { eq, like } from "drizzle-orm"

import { AppModule } from "../src/app.module.js"
import { startApp } from "./start-app.js"

test("departments, sections, and manager employee scope", {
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

  const json = (method: string, value: unknown): RequestInit => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  })

  const authUserIds: string[] = []
  const employeeIds: string[] = []
  const departmentIds: string[] = []
  const sectionIds: string[] = []

  try {
    assert.equal(
      (await request("/api/v1/departments", "no-session")).status,
      401
    )

    const admin = await signUp("admin-dept@example.invalid")
    authUserIds.push(admin.userId)
    await db.insert(role).values({
      id: "test-dept-admin-role",
      key: "test-dept-admin",
      name: "Test dept admin",
    })
    await db
      .insert(permission)
      .values({ id: "test-dept-manage-all", action: "manage", subject: "all" })
    await db.insert(rolePermission).values({
      roleId: "test-dept-admin-role",
      permissionId: "test-dept-manage-all",
    })
    await db
      .insert(userRole)
      .values({ userId: admin.userId, roleId: "test-dept-admin-role" })

    const managerUser = await signUp("manager-dept@example.invalid")
    const sectionManagerUser = await signUp("manager-section@example.invalid")
    const learnerA = await signUp("learner-a-dept@example.invalid")
    const learnerB = await signUp("learner-b-dept@example.invalid")
    const learnerC = await signUp("learner-c-dept@example.invalid")
    authUserIds.push(
      managerUser.userId,
      sectionManagerUser.userId,
      learnerA.userId,
      learnerB.userId,
      learnerC.userId
    )

    for (const [userId, number] of [
      [managerUser.userId, "MGR-001"],
      [sectionManagerUser.userId, "MGR-SEC"],
      [learnerA.userId, "LRN-A"],
      [learnerB.userId, "LRN-B"],
      [learnerC.userId, "LRN-C"],
    ] as const) {
      const created = await request(
        "/api/v1/employees",
        admin.cookie,
        json("POST", { employeeNumber: number, userId, sectionId: null })
      )
      assert.ok(
        created.status === 200 || created.status === 201,
        await created.clone().text()
      )
      employeeIds.push(userId)
    }

    const deptA = await request(
      "/api/v1/departments",
      admin.cookie,
      json("POST", { name: "Dept Alpha", managerId: managerUser.userId })
    )
    assert.ok(
      deptA.status === 200 || deptA.status === 201,
      await deptA.clone().text()
    )
    const deptABody = (await deptA.json()) as { id: string }
    departmentIds.push(deptABody.id)

    const deptB = await request(
      "/api/v1/departments",
      admin.cookie,
      json("POST", { name: "Dept Beta", managerId: null })
    )
    assert.ok(
      deptB.status === 200 || deptB.status === 201,
      await deptB.clone().text()
    )
    const deptBBody = (await deptB.json()) as { id: string }
    departmentIds.push(deptBBody.id)

    const dup = await request(
      "/api/v1/departments",
      admin.cookie,
      json("POST", { name: "Dept Alpha" })
    )
    assert.equal(dup.status, 400)

    const sectionA1 = await request(
      "/api/v1/sections",
      admin.cookie,
      json("POST", {
        departmentId: deptABody.id,
        name: "Alpha One",
        managerId: sectionManagerUser.userId,
      })
    )
    assert.ok(
      sectionA1.status === 200 || sectionA1.status === 201,
      await sectionA1.clone().text()
    )
    const sectionA1Body = (await sectionA1.json()) as {
      id: string
      departmentName: string
      managerName: string | null
    }
    assert.equal(sectionA1Body.departmentName, "Dept Alpha")
    sectionIds.push(sectionA1Body.id)

    const sectionA2 = await request(
      "/api/v1/sections",
      admin.cookie,
      json("POST", {
        departmentId: deptABody.id,
        name: "Alpha Two",
        managerId: null,
      })
    )
    assert.ok(
      sectionA2.status === 200 || sectionA2.status === 201,
      await sectionA2.clone().text()
    )
    const sectionA2Body = (await sectionA2.json()) as { id: string }
    sectionIds.push(sectionA2Body.id)

    const sectionB1 = await request(
      "/api/v1/sections",
      admin.cookie,
      json("POST", {
        departmentId: deptBBody.id,
        name: "Beta One",
        managerId: null,
      })
    )
    assert.ok(
      sectionB1.status === 200 || sectionB1.status === 201,
      await sectionB1.clone().text()
    )
    const sectionB1Body = (await sectionB1.json()) as { id: string }
    sectionIds.push(sectionB1Body.id)

    const sectionDup = await request(
      "/api/v1/sections",
      admin.cookie,
      json("POST", {
        departmentId: deptABody.id,
        name: "Alpha One",
      })
    )
    assert.equal(sectionDup.status, 400)

    await request(
      `/api/v1/employees/${learnerA.userId}`,
      admin.cookie,
      json("PATCH", { sectionId: sectionA1Body.id })
    ).then(async (response) => {
      assert.ok(
        response.status === 200 || response.status === 201,
        await response.clone().text()
      )
    })
    await request(
      `/api/v1/employees/${learnerC.userId}`,
      admin.cookie,
      json("PATCH", { sectionId: sectionA2Body.id })
    ).then(async (response) => {
      assert.ok(
        response.status === 200 || response.status === 201,
        await response.clone().text()
      )
    })
    await request(
      `/api/v1/employees/${learnerB.userId}`,
      admin.cookie,
      json("PATCH", { sectionId: sectionB1Body.id })
    ).then(async (response) => {
      assert.ok(
        response.status === 200 || response.status === 201,
        await response.clone().text()
      )
    })

    await db.insert(role).values({
      id: "test-manager-role",
      key: "test-manager",
      name: "Test manager",
    })
    await db.insert(permission).values([
      {
        id: "test-manager-read-dept",
        action: "read",
        subject: "Department",
      },
      {
        id: "test-manager-read-section",
        action: "read",
        subject: "Section",
      },
      {
        id: "test-manager-read-emp",
        action: "read",
        subject: "Employee",
      },
    ])
    await db.insert(rolePermission).values([
      {
        roleId: "test-manager-role",
        permissionId: "test-manager-read-dept",
      },
      {
        roleId: "test-manager-role",
        permissionId: "test-manager-read-section",
      },
      {
        roleId: "test-manager-role",
        permissionId: "test-manager-read-emp",
      },
    ])
    await db.insert(userRole).values({
      userId: managerUser.userId,
      roleId: "test-manager-role",
    })
    await db.insert(userRole).values({
      userId: sectionManagerUser.userId,
      roleId: "test-manager-role",
    })

    const deniedCreate = await request(
      "/api/v1/departments",
      managerUser.cookie,
      json("POST", { name: "Should Fail" })
    )
    assert.equal(deniedCreate.status, 403)

    // Department manager sees all employees in sections under Dept Alpha.
    const list = await request(
      "/api/v1/employees?perPage=100",
      managerUser.cookie
    )
    assert.equal(list.status, 200, await list.clone().text())
    const listBody = (await list.json()) as {
      items: { id: string; employeeNumber: string }[]
    }
    const numbers = listBody.items.map((item) => item.employeeNumber).sort()
    assert.deepEqual(numbers, ["LRN-A", "LRN-C", "MGR-001"])

    const cross = await request(
      `/api/v1/employees/${learnerB.userId}`,
      managerUser.cookie
    )
    assert.equal(cross.status, 404)

    const ownDept = await request(
      `/api/v1/employees/${learnerA.userId}`,
      managerUser.cookie
    )
    assert.equal(ownDept.status, 200, await ownDept.clone().text())
    const otherSectionSameDept = await request(
      `/api/v1/employees/${learnerC.userId}`,
      managerUser.cookie
    )
    assert.equal(
      otherSectionSameDept.status,
      200,
      await otherSectionSameDept.clone().text()
    )

    // Section manager sees only their section's employees (+ self).
    const sectionList = await request(
      "/api/v1/employees?perPage=100",
      sectionManagerUser.cookie
    )
    assert.equal(sectionList.status, 200, await sectionList.clone().text())
    const sectionListBody = (await sectionList.json()) as {
      items: { id: string; employeeNumber: string }[]
    }
    assert.deepEqual(
      sectionListBody.items.map((item) => item.employeeNumber).sort(),
      ["LRN-A", "MGR-SEC"]
    )
    const sectionCross = await request(
      `/api/v1/employees/${learnerC.userId}`,
      sectionManagerUser.cookie
    )
    assert.equal(sectionCross.status, 404)

    const patchNumberOnly = await request(
      `/api/v1/employees/${learnerA.userId}`,
      admin.cookie,
      json("PATCH", { employeeNumber: "LRN-A2" })
    )
    assert.equal(
      patchNumberOnly.status,
      200,
      await patchNumberOnly.clone().text()
    )
    const patched = (await patchNumberOnly.json()) as {
      employeeNumber: string
      sectionId: string | null
      departmentId: string | null
    }
    assert.equal(patched.employeeNumber, "LRN-A2")
    assert.equal(patched.sectionId, sectionA1Body.id)
    assert.equal(patched.departmentId, deptABody.id)

    // Coarse read Employee without managed org unit must fail closed.
    const unassigned = await signUp("manager-unassigned@example.invalid")
    authUserIds.push(unassigned.userId)
    const unassignedEmployee = await request(
      "/api/v1/employees",
      admin.cookie,
      json("POST", {
        employeeNumber: "MGR-UNA",
        userId: unassigned.userId,
        sectionId: null,
      })
    )
    assert.ok(
      unassignedEmployee.status === 200 || unassignedEmployee.status === 201,
      await unassignedEmployee.clone().text()
    )
    employeeIds.push(unassigned.userId)
    await db.insert(userRole).values({
      userId: unassigned.userId,
      roleId: "test-manager-role",
    })

    const unassignedList = await request(
      "/api/v1/employees?perPage=100",
      unassigned.cookie
    )
    assert.equal(
      unassignedList.status,
      200,
      await unassignedList.clone().text()
    )
    const unassignedBody = (await unassignedList.json()) as {
      items: { id: string; employeeNumber: string }[]
    }
    assert.deepEqual(
      unassignedBody.items.map((item) => item.employeeNumber),
      ["MGR-UNA"]
    )
    const unassignedCross = await request(
      `/api/v1/employees/${learnerA.userId}`,
      unassigned.cookie
    )
    assert.equal(unassignedCross.status, 404)

    const dashboard = await request("/api/v1/dashboard", managerUser.cookie)
    assert.equal(dashboard.status, 200, await dashboard.clone().text())
    const dashboardBody = (await dashboard.json()) as {
      stats: { employeeCount: number }
    }
    assert.equal(dashboardBody.stats.employeeCount, 3)

    const unassignedDashboard = await request(
      "/api/v1/dashboard",
      unassigned.cookie
    )
    assert.equal(
      unassignedDashboard.status,
      200,
      await unassignedDashboard.clone().text()
    )
    const unassignedDashboardBody = (await unassignedDashboard.json()) as {
      stats: { employeeCount: number }
    }
    assert.equal(unassignedDashboardBody.stats.employeeCount, 1)
  } finally {
    for (const id of sectionIds) {
      await db.delete(section).where(eq(section.id, id))
    }
    for (const id of departmentIds) {
      await db.delete(department).where(eq(department.id, id))
    }
    for (const id of employeeIds) {
      await db.delete(employee).where(eq(employee.id, id))
    }
    await db.delete(userRole).where(like(userRole.roleId, "test-%"))
    await db.delete(rolePermission).where(like(rolePermission.roleId, "test-%"))
    await db.delete(permission).where(like(permission.id, "test-%"))
    await db.delete(role).where(like(role.id, "test-%"))
    await app.close()
  }
})
