import assert from "node:assert/strict"
import { test } from "node:test"
import {
  course,
  db,
  employee,
  enrollment,
  permission,
  role,
  rolePermission,
  user,
  userRole,
} from "@et/db"
import { inArray, like } from "drizzle-orm"

import { AppModule } from "../src/app.module.js"
import { AuditService } from "../src/audit/audit.service.js"
import { startApp } from "./start-app.js"

test("HTTP access, related records, and complete dashboard totals", {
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

  const employeeUserIds: string[] = []
  const courseIds: string[] = []
  const authUserIds: string[] = []

  try {
    const admin = await signUp("admin-security@example.invalid")
    authUserIds.push(admin.userId)
    const roles = await db.query.userRole.findMany({
      where: (table, { eq }) => eq(table.userId, admin.userId),
    })
    assert.equal(roles.length, 0, "public sign-up must not grant a demo role")
    assert.equal((await request("/api/v1/courses", admin.cookie)).status, 403)
    assert.equal(
      (await request("/api/v1/audit-logs", admin.cookie)).status,
      403
    )

    await db.insert(role).values({
      id: "test-admin-role",
      key: "test-admin",
      name: "Test admin",
    })
    await db
      .insert(permission)
      .values({ id: "test-manage-all", action: "manage", subject: "all" })
    await db
      .insert(rolePermission)
      .values({ roleId: "test-admin-role", permissionId: "test-manage-all" })
    await db
      .insert(userRole)
      .values({ userId: admin.userId, roleId: "test-admin-role" })

    const invalid = await request(
      "/api/v1/courses",
      admin.cookie,
      jsonPost({ code: "", title: "" })
    )
    assert.equal(invalid.status, 400, await invalid.text())

    const courses = Array.from({ length: 125 }, (_, index) => ({
      id: `dashboard-course-${index}`,
      code: `C-${String(index).padStart(3, "0")}`,
      title: `Course ${index}`,
      description: "Dashboard count fixture",
      status: index === 124 ? ("published" as const) : ("draft" as const),
    }))
    courseIds.push(...courses.map((row) => row.id))
    await db.insert(course).values(courses)

    const summaryResponse = await request("/api/v1/dashboard", admin.cookie)
    assert.equal(
      summaryResponse.status,
      200,
      await summaryResponse.clone().text()
    )
    const summary = (await summaryResponse.json()) as {
      stats: { courseCount: number; publishedCourseCount: number }
      daily: unknown[]
    }
    assert.equal(summary.stats.courseCount, 125)
    assert.equal(summary.stats.publishedCourseCount, 1)
    assert.equal(summary.daily.length, 90)

    const courseSearch = await request(
      "/api/v1/courses?page=1&perPage=1&search=Course%20124",
      admin.cookie
    )
    assert.equal(courseSearch.status, 200, await courseSearch.clone().text())
    const searchedCourses = (await courseSearch.json()) as {
      items: Array<{ title: string }>
      total: number
    }
    assert.equal(searchedCourses.total, 1)
    assert.equal(searchedCourses.items[0]?.title, "Course 124")

    const courseFilter = await request(
      "/api/v1/courses?page=1&perPage=1&filter=code:equals:C-124",
      admin.cookie
    )
    assert.equal(courseFilter.status, 200, await courseFilter.clone().text())
    assert.equal(((await courseFilter.json()) as { total: number }).total, 1)
    const sortedCourses = await request(
      "/api/v1/courses?page=1&perPage=1&sort=code:desc",
      admin.cookie
    )
    assert.equal(sortedCourses.status, 200)
    assert.equal(
      ((await sortedCourses.json()) as { items: Array<{ code: string }> })
        .items[0]?.code,
      "C-124"
    )
    assert.equal(
      (
        await request(
          "/api/v1/courses?filter=title:before:2026-01-01",
          admin.cookie
        )
      ).status,
      400
    )

    // Employee list page searches, filters, and sorts before paginating.
    const employees = Array.from({ length: 30 }, (_, index) => ({
      id: crypto.randomUUID(),
      employeeNumber: `EMP-${String(index).padStart(2, "0")}`,
    }))
    employeeUserIds.push(...employees.map((row) => row.id))
    await db.insert(user).values(
      employees.map((row) => ({
        id: row.id,
        name: `Employee ${row.employeeNumber}`,
        email: `${row.id}@example.invalid`,
      }))
    )
    await db.insert(employee).values(employees)

    type ListPage = { items: Array<Record<string, unknown>>; total: number }
    async function listPage(path: string) {
      const response = await request(path, admin.cookie)
      assert.equal(response.status, 200, await response.clone().text())
      return (await response.json()) as ListPage
    }
    const searchedEmployees = await listPage(
      "/api/v1/employees?page=1&perPage=5&search=EMP-1"
    )
    assert.equal(searchedEmployees.total, 10)
    assert.equal(searchedEmployees.items.length, 5)
    const filteredEmployees = await listPage(
      "/api/v1/employees?page=1&perPage=5&filter=employeeNumber:equals:EMP-07"
    )
    assert.equal(filteredEmployees.total, 1)
    assert.equal(filteredEmployees.items[0]?.employeeNumber, "EMP-07")
    const sortedEmployees = await listPage(
      "/api/v1/employees?page=1&perPage=1&sort=employeeNumber:desc"
    )
    assert.equal(sortedEmployees.items[0]?.employeeNumber, "EMP-29")
    assert.equal(
      (
        await request(
          "/api/v1/employees?filter=createdAt:contains:2026",
          admin.cookie
        )
      ).status,
      400
    )

    const auditResourceId = `security-audit-${crypto.randomUUID()}`
    await new AuditService().record({
      actorId: admin.userId,
      actorType: "USER",
      action: "SECURITY_TEST_EVENT",
      resourceType: "security-test",
      resourceId: auditResourceId,
    })
    const auditResponse = await request(
      `/api/v1/audit-logs?resourceType=security-test&perPage=1`,
      admin.cookie
    )
    assert.equal(auditResponse.status, 200, await auditResponse.clone().text())
    const auditHistory = (await auditResponse.json()) as {
      items: Array<{ resourceId: string; action: string }>
      total: number
    }
    assert.equal(auditHistory.total, 1)
    assert.equal(auditHistory.items[0]?.resourceId, auditResourceId)
    assert.equal(auditHistory.items[0]?.action, "SECURITY_TEST_EVENT")
    const filteredAudit = await request(
      `/api/v1/audit-logs?q=SECURITY_TEST_EVENT&status=success&sort=oldest`,
      admin.cookie
    )
    assert.equal(filteredAudit.status, 200)
    assert.equal(((await filteredAudit.json()) as { total: number }).total, 1)
    assert.equal(
      (await request("/api/v1/audit-logs?perPage=101", admin.cookie)).status,
      400
    )

    // Learner-scoped access: enrollments are visible only to their owner.
    const member = await signUp("learner-security@example.invalid")
    authUserIds.push(member.userId)
    assert.equal(
      (await request("/api/v1/audit-logs", member.cookie)).status,
      403
    )
    await db.insert(role).values({
      id: "test-learner-role",
      key: "test-learner",
      name: "Test learner",
    })
    await db.insert(permission).values([
      {
        id: "test-read-enrollment",
        action: "read",
        subject: "Enrollment",
        conditions: { employeeId: "${user.id}" },
      },
      {
        id: "test-create-enrollment",
        action: "create",
        subject: "Enrollment",
        conditions: { employeeId: "${user.id}" },
      },
      {
        id: "test-read-employee",
        action: "read",
        subject: "Employee",
        conditions: { id: "${user.id}" },
      },
      {
        id: "test-read-course",
        action: "read",
        subject: "Course",
        conditions: { status: "published" },
      },
    ])
    await db.insert(rolePermission).values([
      { roleId: "test-learner-role", permissionId: "test-read-enrollment" },
      { roleId: "test-learner-role", permissionId: "test-create-enrollment" },
      { roleId: "test-learner-role", permissionId: "test-read-employee" },
      { roleId: "test-learner-role", permissionId: "test-read-course" },
    ])
    await db
      .insert(userRole)
      .values({ userId: member.userId, roleId: "test-learner-role" })

    await db.insert(employee).values({
      id: member.userId,
      employeeNumber: "EMP-MEMBER",
    })
    employeeUserIds.push(member.userId)

    const adminEmployeeId = crypto.randomUUID()
    await db.insert(user).values({
      id: adminEmployeeId,
      name: "Admin employee",
      email: `${adminEmployeeId}@example.invalid`,
    })
    await db
      .insert(employee)
      .values({ id: adminEmployeeId, employeeNumber: "EMP-ADMIN" })
    employeeUserIds.push(adminEmployeeId)

    // Learners cannot use admin direct-enroll; they enroll via /learning/enrollments.
    const forbiddenEmployee = await request(
      "/api/v1/enrollments",
      member.cookie,
      jsonPost({
        courseId: "dashboard-course-124",
        employeeId: adminEmployeeId,
      })
    )
    assert.equal(forbiddenEmployee.status, 403, await forbiddenEmployee.text())
    const forbiddenSelfDirect = await request(
      "/api/v1/enrollments",
      member.cookie,
      jsonPost({
        courseId: "dashboard-course-124",
        employeeId: member.userId,
      })
    )
    assert.equal(
      forbiddenSelfDirect.status,
      403,
      await forbiddenSelfDirect.text()
    )

    // Seed a member enrollment for list/dashboard scoping assertions.
    const memberEnrollmentId = crypto.randomUUID()
    await db.insert(enrollment).values({
      id: memberEnrollmentId,
      courseId: "dashboard-course-124",
      employeeId: member.userId,
      status: "active",
      enrolledAt: new Date(),
      createdBy: member.userId,
    })

    const adminEnrollment = await request(
      "/api/v1/enrollments",
      admin.cookie,
      jsonPost({
        courseId: "dashboard-course-124",
        employeeId: adminEmployeeId,
      })
    )
    assert.equal(
      adminEnrollment.status,
      201,
      await adminEnrollment.clone().text()
    )

    const memberEnrollments = await request(
      "/api/v1/enrollments?page=1&perPage=10",
      member.cookie
    )
    assert.equal(memberEnrollments.status, 200)
    assert.equal(
      ((await memberEnrollments.json()) as { total: number }).total,
      1
    )
    const memberDashboard = await request("/api/v1/dashboard", member.cookie)
    assert.equal(memberDashboard.status, 200)
    const memberSummary = (await memberDashboard.json()) as {
      stats: {
        courseCount: number
        employeeCount: number
        enrollmentCount: number
      }
    }
    assert.equal(memberSummary.stats.courseCount, 1)
    assert.equal(memberSummary.stats.employeeCount, 1)
    assert.equal(memberSummary.stats.enrollmentCount, 1)
  } finally {
    await db
      .delete(enrollment)
      .where(
        inArray(
          enrollment.courseId,
          courseIds.length ? courseIds : ["__none__"]
        )
      )
    await db
      .delete(rolePermission)
      .where(
        inArray(rolePermission.roleId, ["test-admin-role", "test-learner-role"])
      )
    await db
      .delete(permission)
      .where(
        inArray(permission.id, [
          "test-manage-all",
          "test-read-enrollment",
          "test-create-enrollment",
          "test-read-employee",
          "test-read-course",
        ])
      )
    await db
      .delete(role)
      .where(inArray(role.id, ["test-admin-role", "test-learner-role"]))
    if (employeeUserIds.length)
      await db.delete(employee).where(inArray(employee.id, employeeUserIds))
    if (courseIds.length)
      await db.delete(course).where(like(course.id, "dashboard-course-%"))
    await db.delete(userRole).where(inArray(userRole.userId, authUserIds))
    if (authUserIds.length)
      await db.delete(user).where(inArray(user.id, authUserIds))
    if (employeeUserIds.length)
      await db.delete(user).where(inArray(user.id, employeeUserIds))

    await app.close()
  }
})
