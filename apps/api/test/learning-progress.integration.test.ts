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

test("online learning progress: sequential completion, completion, resume, denials", {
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

  type LessonSpec = {
    id: string
    title: string
    isMandatory: boolean
    requireSequential: boolean
  }

  async function makePublishedCourse(
    adminCookie: string,
    code: string,
    structure: Array<{ title: string; lessons: Array<Omit<LessonSpec, "id">> }>
  ) {
    const created = await request(
      "/api/v1/courses",
      adminCookie,
      json("POST", { code, title: `Course ${code}`, capacity: null })
    )
    assert.equal(created.status, 201, await created.clone().text())
    const courseId = ((await created.json()) as { id: string }).id

    const lessons: LessonSpec[] = []
    for (const mod of structure) {
      const modRes = await request(
        `/api/v1/courses/${courseId}/modules`,
        adminCookie,
        json("POST", { title: mod.title })
      )
      assert.equal(modRes.status, 201, await modRes.clone().text())
      const moduleId = ((await modRes.json()) as { id: string }).id
      for (const lessonSpec of mod.lessons) {
        const lessonRes = await request(
          `/api/v1/modules/${moduleId}/lessons`,
          adminCookie,
          json("POST", lessonSpec)
        )
        assert.equal(lessonRes.status, 201, await lessonRes.clone().text())
        const row = (await lessonRes.json()) as { id: string }
        lessons.push({ id: row.id, ...lessonSpec })
      }
    }

    const published = await request(
      `/api/v1/courses/${courseId}/publish`,
      adminCookie,
      { method: "POST" }
    )
    assert.equal(published.status, 201, await published.clone().text())

    return { courseId, lessons }
  }

  try {
    await seedRolesAndPermissions()

    const admin = await signUp("admin-progress@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learnerA = await signUp("learner-progress-a@example.invalid")
    await assignRoleByKey(learnerA.userId, ROLE_LEARNER)
    const learnerB = await signUp("learner-progress-b@example.invalid")
    await assignRoleByKey(learnerB.userId, ROLE_LEARNER)

    // Employees for A and B (employee.id = user.id).
    for (const [cookieUserId, number] of [
      [learnerA.userId, "LP-A"],
      [learnerB.userId, "LP-B"],
    ] as const) {
      const res = await request(
        "/api/v1/employees",
        admin.cookie,
        json("POST", { employeeNumber: number, userId: cookieUserId })
      )
      assert.equal(res.status, 201, await res.clone().text())
    }

    // Course 1: M1 [L1 mandatory+seq, L2 optional], M2 [L3 mandatory+seq].
    const { courseId, lessons } = await makePublishedCourse(
      admin.cookie,
      "LP-101",
      [
        {
          title: "Module 1",
          lessons: [
            { title: "Lesson 1", isMandatory: true, requireSequential: true },
            { title: "Lesson 2", isMandatory: false, requireSequential: false },
          ],
        },
        {
          title: "Module 2",
          lessons: [
            { title: "Lesson 3", isMandatory: true, requireSequential: true },
          ],
        },
      ]
    )
    const [lesson1, lesson2, lesson3] = lessons

    // Enroll learner A only.
    const enroll = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId, employeeId: learnerA.userId })
    )
    assert.equal(enroll.status, 201, await enroll.clone().text())

    // A opens the course player: 200, modules/lessons/content visible, 0%.
    const player = await request(
      `/api/v1/learning/courses/${courseId}`,
      learnerA.cookie
    )
    assert.equal(player.status, 200, await player.clone().text())
    const playerBody = (await player.json()) as {
      enrollment: { status: string }
      modules: Array<{
        lessons: Array<{
          id: string
          content: string
          completed: boolean
          locked: boolean
        }>
      }>
      lessons: Array<{ id: string; completed: boolean; locked: boolean }>
      progress: {
        percent: number
        completedLessons: number
        totalLessons: number
      }
    }
    assert.equal(playerBody.enrollment.status, "active")
    assert.equal(
      playerBody.modules[0]?.lessons[0]?.content.length !== undefined,
      true
    )
    assert.equal(playerBody.progress.percent, 0)
    assert.equal(playerBody.progress.totalLessons, 3)

    // Sequential: lesson 3 (later) cannot be completed before its predecessors.
    const outOfOrder = await request(
      `/api/v1/learning/lessons/${lesson3!.id}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(outOfOrder.status, 400, await outOfOrder.clone().text())

    // Complete lesson 1: progress updates, timestamped.
    const done1 = await request(
      `/api/v1/learning/lessons/${lesson1!.id}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(done1.status, 201, await done1.clone().text())
    const done1Body = (await done1.json()) as {
      lessonProgress: { completedAt: string }
      progress: { completedLessons: number; percent: number }
      completed: boolean
    }
    assert.ok(done1Body.lessonProgress.completedAt)
    assert.equal(done1Body.progress.completedLessons, 1)
    assert.equal(done1Body.completed, false)

    // Optional lesson 2 can be completed but does not block completion.
    const done2 = await request(
      `/api/v1/learning/lessons/${lesson2!.id}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(done2.status, 201, await done2.clone().text())

    // A repeat of a completed lesson is an idempotent no-op (still 201, no dup).
    const repeat1 = await request(
      `/api/v1/learning/lessons/${lesson1!.id}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(repeat1.status, 201, await repeat1.clone().text())

    // Complete the final mandatory lesson 3: course completes.
    const done3 = await request(
      `/api/v1/learning/lessons/${lesson3!.id}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(done3.status, 201, await done3.clone().text())
    const done3Body = (await done3.json()) as {
      completed: boolean
      progress: { percent: number }
    }
    assert.equal(done3Body.completed, true)
    assert.equal(done3Body.progress.percent, 100)

    // Resume: reopening shows completed enrollment and all lessons complete.
    const resumed = await request(
      `/api/v1/learning/courses/${courseId}`,
      learnerA.cookie
    )
    assert.equal(resumed.status, 200, await resumed.clone().text())
    const resumedBody = (await resumed.json()) as {
      enrollment: { status: string; completedAt: string | null }
      lessons: Array<{ completed: boolean }>
      progress: { completed: boolean; percent: number }
    }
    assert.equal(resumedBody.enrollment.status, "completed")
    assert.ok(resumedBody.enrollment.completedAt)
    assert.equal(resumedBody.progress.completed, true)
    assert.equal(resumedBody.progress.percent, 100)
    assert.ok(resumedBody.lessons.every((l) => l.completed))

    // Completing again on a completed enrollment is rejected.
    const afterComplete = await request(
      `/api/v1/learning/lessons/${lesson3!.id}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(afterComplete.status, 400, await afterComplete.clone().text())

    // BR-004: learner B is not enrolled → cannot complete a lesson (403).
    const bComplete = await request(
      `/api/v1/learning/lessons/${lesson1!.id}/complete`,
      learnerB.cookie,
      { method: "POST" }
    )
    assert.equal(bComplete.status, 403, await bComplete.clone().text())

    // Mandatory-only completion: optional lesson may remain; course still completes.
    const course2 = await makePublishedCourse(admin.cookie, "LP-102", [
      {
        title: "Only Module",
        lessons: [
          { title: "Required", isMandatory: true, requireSequential: true },
          {
            title: "Optional Extra",
            isMandatory: false,
            requireSequential: false,
          },
        ],
      },
    ])
    await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: course2.courseId, employeeId: learnerB.userId })
    )
    const required = course2.lessons[0]!
    const c2done = await request(
      `/api/v1/learning/lessons/${required.id}/complete`,
      learnerB.cookie,
      { method: "POST" }
    )
    assert.equal(c2done.status, 201, await c2done.clone().text())
    const c2body = (await c2done.json()) as { completed: boolean }
    assert.equal(
      c2body.completed,
      true,
      "completing mandatory lessons completes the course even with an optional lesson left"
    )

    // Learner home reflects the completed course.
    const home = await request("/api/v1/learning/my-courses", learnerB.cookie)
    assert.equal(home.status, 200, await home.clone().text())
    const homeBody = (await home.json()) as Array<{
      course: { code: string }
      status: string
      progress: { completed: boolean }
    }>
    const lp102 = homeBody.find((item) => item.course.code === "LP-102")
    assert.ok(lp102)
    assert.equal(lp102!.status, "completed")
    assert.equal(lp102!.progress.completed, true)
  } finally {
    await app.close()
  }
})
