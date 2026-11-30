import assert from "node:assert/strict"
import { test } from "node:test"

import { AppModule } from "../src/app.module.js"
import {
  assignRoleByKey,
  ROLE_ADMIN,
  ROLE_LEARNER,
  ROLE_MANAGER,
  seedRolesAndPermissions,
} from "../src/authz/permissions.js"
import { startApp } from "./start-app.js"

test("self-enrollment, approval, prerequisites, invite-only", {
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

  async function makeEmployee(
    adminCookie: string,
    userId: string,
    employeeNumber: string,
    sectionId: string | null = null
  ) {
    const response = await request(
      "/api/v1/employees",
      adminCookie,
      json("POST", { employeeNumber, userId, sectionId })
    )
    assert.equal(response.status, 201, await response.clone().text())
  }

  async function makePublishedCourse(
    adminCookie: string,
    code: string,
    enrollmentMode: "open" | "approval" | "invite_only"
  ) {
    const created = await request(
      "/api/v1/courses",
      adminCookie,
      json("POST", {
        code,
        title: `Course ${code}`,
        enrollmentMode,
      })
    )
    assert.equal(created.status, 201, await created.clone().text())
    const course = (await created.json()) as {
      id: string
      enrollmentMode: string
    }
    assert.equal(course.enrollmentMode, enrollmentMode)

    const mod = await request(
      `/api/v1/courses/${course.id}/modules`,
      adminCookie,
      json("POST", { title: "Module 1" })
    )
    const modRow = (await mod.json()) as { id: string }
    await request(
      `/api/v1/modules/${modRow.id}/lessons`,
      adminCookie,
      json("POST", { title: "Lesson 1", content: "Read.", isMandatory: true })
    )
    const published = await request(
      `/api/v1/courses/${course.id}/publish`,
      adminCookie,
      { method: "POST" }
    )
    assert.equal(published.status, 201, await published.clone().text())
    return course.id
  }

  try {
    await seedRolesAndPermissions()

    const admin = await signUp("admin-enroll-mode@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)

    const manager = await signUp("manager-enroll-mode@example.invalid")
    const learnerA = await signUp("learner-a-enroll-mode@example.invalid")
    const learnerB = await signUp("learner-b-enroll-mode@example.invalid")
    await assignRoleByKey(manager.userId, ROLE_MANAGER)
    await assignRoleByKey(learnerA.userId, ROLE_LEARNER)
    await assignRoleByKey(learnerB.userId, ROLE_LEARNER)

    await makeEmployee(admin.cookie, manager.userId, "MGR-EM")
    await makeEmployee(admin.cookie, learnerA.userId, "LRN-EM-A")
    await makeEmployee(admin.cookie, learnerB.userId, "LRN-EM-B")

    const deptA = await request(
      "/api/v1/departments",
      admin.cookie,
      json("POST", { name: "Enroll Mode Alpha", managerId: manager.userId })
    )
    assert.equal(deptA.status, 201, await deptA.clone().text())
    const deptAId = ((await deptA.json()) as { id: string }).id
    const deptB = await request(
      "/api/v1/departments",
      admin.cookie,
      json("POST", { name: "Enroll Mode Beta", managerId: null })
    )
    assert.equal(deptB.status, 201, await deptB.clone().text())
    const deptBId = ((await deptB.json()) as { id: string }).id

    const sectionA = await request(
      "/api/v1/sections",
      admin.cookie,
      json("POST", {
        departmentId: deptAId,
        name: "Enroll Mode Alpha Section",
      })
    )
    assert.equal(sectionA.status, 201, await sectionA.clone().text())
    const sectionAId = ((await sectionA.json()) as { id: string }).id
    const sectionB = await request(
      "/api/v1/sections",
      admin.cookie,
      json("POST", {
        departmentId: deptBId,
        name: "Enroll Mode Beta Section",
      })
    )
    assert.equal(sectionB.status, 201, await sectionB.clone().text())
    const sectionBId = ((await sectionB.json()) as { id: string }).id

    await request(
      `/api/v1/employees/${learnerA.userId}`,
      admin.cookie,
      json("PATCH", { sectionId: sectionAId })
    )
    await request(
      `/api/v1/employees/${learnerB.userId}`,
      admin.cookie,
      json("PATCH", { sectionId: sectionBId })
    )

    const openCourse = await makePublishedCourse(
      admin.cookie,
      "OPEN-101",
      "open"
    )
    const approvalCourse = await makePublishedCourse(
      admin.cookie,
      "APPR-101",
      "approval"
    )
    const inviteCourse = await makePublishedCourse(
      admin.cookie,
      "INV-101",
      "invite_only"
    )
    const prereqCourse = await makePublishedCourse(
      admin.cookie,
      "PREREQ-101",
      "open"
    )
    const gatedCourse = await makePublishedCourse(
      admin.cookie,
      "GATED-101",
      "open"
    )

    const setPrereq = await request(
      `/api/v1/courses/${gatedCourse}/prerequisites`,
      admin.cookie,
      json("PUT", { prerequisiteCourseIds: [prereqCourse] })
    )
    assert.equal(setPrereq.status, 200, await setPrereq.clone().text())

    // Open: learner self-enrolls to active.
    const selfOpen = await request(
      "/api/v1/learning/enrollments",
      learnerA.cookie,
      json("POST", { courseId: openCourse })
    )
    assert.equal(selfOpen.status, 201, await selfOpen.clone().text())
    assert.equal(
      ((await selfOpen.json()) as { status: string }).status,
      "active"
    )

    // Approval: request becomes pending_approval.
    const requestEnroll = await request(
      "/api/v1/learning/enrollments",
      learnerA.cookie,
      json("POST", { courseId: approvalCourse })
    )
    assert.equal(requestEnroll.status, 201, await requestEnroll.clone().text())
    const pending = (await requestEnroll.json()) as {
      id: string
      status: string
    }
    assert.equal(pending.status, "pending_approval")

    // Pending learner cannot open course content.
    const pendingPlayer = await request(
      `/api/v1/learning/courses/${approvalCourse}`,
      learnerA.cookie
    )
    assert.equal(pendingPlayer.status, 403, await pendingPlayer.clone().text())

    // Manager of learner A approves.
    const approved = await request(
      `/api/v1/enrollments/${pending.id}/approve`,
      manager.cookie,
      { method: "POST" }
    )
    assert.equal(approved.status, 201, await approved.clone().text())
    assert.equal(
      ((await approved.json()) as { status: string }).status,
      "active"
    )

    // After approve, content is available.
    assert.equal(
      (
        await request(
          `/api/v1/learning/courses/${approvalCourse}`,
          learnerA.cookie
        )
      ).status,
      200
    )

    // Cross-department: learner B requests; manager of A cannot approve.
    const bRequest = await request(
      "/api/v1/learning/enrollments",
      learnerB.cookie,
      json("POST", { courseId: approvalCourse })
    )
    assert.equal(bRequest.status, 201, await bRequest.clone().text())
    const bPending = (await bRequest.json()) as { id: string }
    const crossDept = await request(
      `/api/v1/enrollments/${bPending.id}/approve`,
      manager.cookie,
      { method: "POST" }
    )
    assert.equal(crossDept.status, 403, await crossDept.clone().text())

    // Admin can approve any.
    const adminApprove = await request(
      `/api/v1/enrollments/${bPending.id}/approve`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(adminApprove.status, 201, await adminApprove.clone().text())

    // Invite-only rejects learner self-enroll.
    const inviteSelf = await request(
      "/api/v1/learning/enrollments",
      learnerA.cookie,
      json("POST", { courseId: inviteCourse })
    )
    assert.equal(inviteSelf.status, 400, await inviteSelf.clone().text())

    // Admin direct enroll still works for invite-only.
    const adminInvite = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: inviteCourse, employeeId: learnerA.userId })
    )
    assert.equal(adminInvite.status, 201, await adminInvite.clone().text())

    // Prerequisites unmet → 400.
    const gatedFail = await request(
      "/api/v1/learning/enrollments",
      learnerA.cookie,
      json("POST", { courseId: gatedCourse })
    )
    assert.equal(gatedFail.status, 400, await gatedFail.clone().text())

    // Complete prereq (admin enroll + mark complete via lesson).
    await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: prereqCourse, employeeId: learnerA.userId })
    )
    const prereqDetail = await request(
      `/api/v1/courses/${prereqCourse}`,
      admin.cookie
    )
    const prereqBody = (await prereqDetail.json()) as {
      modules: Array<{ lessons: Array<{ id: string }> }>
    }
    const prereqLesson = prereqBody.modules[0]!.lessons[0]!.id
    const complete = await request(
      `/api/v1/learning/lessons/${prereqLesson}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(complete.status, 201, await complete.clone().text())

    // Now gated enroll succeeds.
    const gatedOk = await request(
      "/api/v1/learning/enrollments",
      learnerA.cookie,
      json("POST", { courseId: gatedCourse })
    )
    assert.equal(gatedOk.status, 201, await gatedOk.clone().text())
    assert.equal(
      ((await gatedOk.json()) as { status: string }).status,
      "active"
    )

    // Catalog lists open/approval courses with eligibility flags.
    const catalog = await request("/api/v1/learning/catalog", learnerA.cookie)
    assert.equal(catalog.status, 200, await catalog.clone().text())
    const catalogBody = (await catalog.json()) as {
      items: Array<{
        code: string
        enrollmentMode: string
        canEnroll: boolean
        canRequest: boolean
      }>
    }
    assert.ok(catalogBody.items.some((item) => item.code === "OPEN-101"))
    assert.ok(!catalogBody.items.some((item) => item.code === "INV-101"))

    // Approve re-checks prerequisites added after the request was filed.
    const lateApprovalCourse = await makePublishedCourse(
      admin.cookie,
      "LATE-PREREQ-101",
      "approval"
    )
    const lateRequest = await request(
      "/api/v1/learning/enrollments",
      learnerB.cookie,
      json("POST", { courseId: lateApprovalCourse })
    )
    assert.equal(lateRequest.status, 201, await lateRequest.clone().text())
    const latePending = (await lateRequest.json()) as { id: string }
    const latePrereq = await request(
      `/api/v1/courses/${lateApprovalCourse}/prerequisites`,
      admin.cookie,
      json("PUT", { prerequisiteCourseIds: [prereqCourse] })
    )
    assert.equal(latePrereq.status, 200, await latePrereq.clone().text())
    const lateApprove = await request(
      `/api/v1/enrollments/${latePending.id}/approve`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(lateApprove.status, 400, await lateApprove.clone().text())

    // Cycle prerequisites rejected.
    const cycle = await request(
      `/api/v1/courses/${prereqCourse}/prerequisites`,
      admin.cookie,
      json("PUT", { prerequisiteCourseIds: [gatedCourse] })
    )
    assert.equal(cycle.status, 400, await cycle.clone().text())
  } finally {
    await app.close()
  }
})
