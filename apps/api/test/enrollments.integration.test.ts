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

test("enrollment and learner home: scope, duplicates, capacity, denials", {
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
    employeeNumber: string
  ) {
    const response = await request(
      "/api/v1/employees",
      adminCookie,
      json("POST", { employeeNumber, userId })
    )
    assert.equal(response.status, 201, await response.clone().text())
  }

  async function makePublishedCourse(
    adminCookie: string,
    code: string,
    capacity: number | null
  ) {
    const created = await request(
      "/api/v1/courses",
      adminCookie,
      json("POST", { code, title: `Course ${code}`, capacity })
    )
    assert.equal(created.status, 201, await created.clone().text())
    const course = (await created.json()) as { id: string }

    const mod = await request(
      `/api/v1/courses/${course.id}/modules`,
      adminCookie,
      json("POST", { title: "Module 1" })
    )
    const modRow = (await mod.json()) as { id: string }
    const lesson = await request(
      `/api/v1/modules/${modRow.id}/lessons`,
      adminCookie,
      json("POST", { title: "Lesson 1", content: "Read.", isMandatory: true })
    )
    assert.equal(lesson.status, 201, await lesson.clone().text())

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

    const admin = await signUp("admin-enroll@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learnerA = await signUp("learner-a@example.invalid")
    await assignRoleByKey(learnerA.userId, ROLE_LEARNER)
    const learnerB = await signUp("learner-b@example.invalid")
    await assignRoleByKey(learnerB.userId, ROLE_LEARNER)

    await makeEmployee(admin.cookie, learnerA.userId, "E-A")
    await makeEmployee(admin.cookie, learnerB.userId, "E-B")

    const courseId = await makePublishedCourse(admin.cookie, "ENR-101", 5)

    // Enroll learner A: active enrollment is created.
    const enrolled = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId, employeeId: learnerA.userId })
    )
    assert.equal(enrolled.status, 201, await enrolled.clone().text())
    assert.equal(
      ((await enrolled.json()) as { status: string }).status,
      "active"
    )

    // BR-003: a second active enrollment for the same employee+course is 400.
    const duplicate = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId, employeeId: learnerA.userId })
    )
    assert.equal(duplicate.status, 400, await duplicate.clone().text())

    // Capacity: a capacity-1 course rejects the second learner.
    const smallCourse = await makePublishedCourse(admin.cookie, "ENR-CAP", 1)
    assert.equal(
      (
        await request(
          "/api/v1/enrollments",
          admin.cookie,
          json("POST", { courseId: smallCourse, employeeId: learnerA.userId })
        )
      ).status,
      201
    )
    const overCapacity = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: smallCourse, employeeId: learnerB.userId })
    )
    assert.equal(overCapacity.status, 400, await overCapacity.clone().text())

    // Enrolling into a draft/unpublished course is rejected.
    const draft = await request(
      "/api/v1/courses",
      admin.cookie,
      json("POST", { code: "ENR-DRAFT", title: "Draft" })
    )
    const draftId = ((await draft.json()) as { id: string }).id
    const intoDraft = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: draftId, employeeId: learnerB.userId })
    )
    assert.equal(intoDraft.status, 400, await intoDraft.clone().text())

    // Unknown course is a deliberate 400.
    const unknownCourse = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: "does-not-exist", employeeId: learnerB.userId })
    )
    assert.equal(unknownCourse.status, 400, await unknownCourse.clone().text())

    // Learner home shows A's two enrollments; B sees none of A's records.
    const aHome = await request("/api/v1/learning/my-courses", learnerA.cookie)
    assert.equal(aHome.status, 200, await aHome.clone().text())
    const aHomeBody = (await aHome.json()) as Array<{
      course: { code: string }
    }>
    assert.equal(aHomeBody.length, 2)
    assert.ok(
      aHomeBody.some((item) => item.course.code === "ENR-101"),
      "learner A sees the ENR-101 enrollment"
    )

    const bHome = await request("/api/v1/learning/my-courses", learnerB.cookie)
    assert.deepEqual(await bHome.json(), [])

    // The enrollment list is scoped to the actor's own rows.
    const aList = await request("/api/v1/enrollments", learnerA.cookie)
    assert.equal(((await aList.json()) as { total: number }).total, 2) // ENR-101 + ENR-CAP
    const bList = await request("/api/v1/enrollments", learnerB.cookie)
    assert.equal(((await bList.json()) as { total: number }).total, 0)

    // A can open their own course player; B (not enrolled) is forbidden.
    const aPlayer = await request(
      `/api/v1/learning/courses/${courseId}`,
      learnerA.cookie
    )
    assert.equal(aPlayer.status, 200, await aPlayer.clone().text())
    const playerBody = (await aPlayer.json()) as {
      enrollment: { status: string }
      modules: Array<{ lessons: Array<{ title: string }> }>
      progress: { percent: number }
    }
    assert.equal(playerBody.enrollment.status, "active")
    assert.equal(playerBody.modules[0]?.lessons[0]?.title, "Lesson 1")
    assert.equal(playerBody.progress.percent, 0)

    const bPlayer = await request(
      `/api/v1/learning/courses/${courseId}`,
      learnerB.cookie
    )
    assert.equal(bPlayer.status, 403, await bPlayer.clone().text())

    // BR-014: once the course has an active enrollment its structure is locked.
    const blockedAddModule = await request(
      `/api/v1/courses/${courseId}/modules`,
      admin.cookie,
      json("POST", { title: "Should Fail" })
    )
    assert.equal(
      blockedAddModule.status,
      400,
      await blockedAddModule.clone().text()
    )

    const lockedDetail = await request(
      `/api/v1/courses/${courseId}`,
      admin.cookie
    )
    const lockedBody = (await lockedDetail.json()) as {
      modules: Array<{
        id: string
        title: string
        position: number
        lessons: Array<{ id: string; title: string; content: string }>
      }>
    }
    const onlyModule = lockedBody.modules[0]!
    const lessonOfLocked = onlyModule.lessons[0]!

    // Renaming a module (non-structural) is still allowed after enrollment.
    const renameModule = await request(
      `/api/v1/modules/${onlyModule.id}`,
      admin.cookie,
      json("PATCH", {
        title: "Renamed After Enrollment",
        position: onlyModule.position,
      })
    )
    assert.equal(renameModule.status, 200, await renameModule.clone().text())

    // Editing lesson body text is allowed, but toggling a structural flag is not.
    const editBody = await request(
      `/api/v1/lessons/${lessonOfLocked.id}`,
      admin.cookie,
      json("PATCH", {
        title: lessonOfLocked.title,
        content: "Updated body after enrollment",
        isMandatory: true,
        requireSequential: true,
        position: 1,
      })
    )
    assert.equal(editBody.status, 200, await editBody.clone().text())

    const toggleMandatory = await request(
      `/api/v1/lessons/${lessonOfLocked.id}`,
      admin.cookie,
      json("PATCH", {
        title: lessonOfLocked.title,
        content: "Updated body after enrollment",
        isMandatory: false,
        requireSequential: true,
        position: 1,
      })
    )
    assert.equal(
      toggleMandatory.status,
      400,
      await toggleMandatory.clone().text()
    )

    // Deleting a lesson is blocked once enrolled.
    const deleteLocked = await request(
      `/api/v1/lessons/${lessonOfLocked.id}`,
      admin.cookie,
      { method: "DELETE" }
    )
    assert.equal(deleteLocked.status, 400, await deleteLocked.clone().text())

    // A learner cannot create enrollments.
    const deniedCreate = await request(
      "/api/v1/enrollments",
      learnerA.cookie,
      json("POST", { courseId, employeeId: learnerA.userId })
    )
    assert.equal(deniedCreate.status, 403, await deniedCreate.clone().text())
  } finally {
    await app.close()
  }
})
