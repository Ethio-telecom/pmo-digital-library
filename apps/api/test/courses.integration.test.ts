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

test("course authoring: create, modules/lessons, publish, learner visibility", {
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
  const jsonPatch = (value: unknown): RequestInit => ({
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  })

  try {
    await seedRolesAndPermissions()

    const admin = await signUp("admin-course@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learner = await signUp("learner-course@example.invalid")
    await assignRoleByKey(learner.userId, ROLE_LEARNER)

    // Create: an authorized author makes an online course; it starts as a draft.
    const created = await request(
      "/api/v1/courses",
      admin.cookie,
      jsonPost({
        code: "CRS-101",
        title: "Workplace Safety",
        description: "Core safety training for all staff.",
        capacity: 25,
      })
    )
    assert.equal(created.status, 201, await created.clone().text())
    const course = (await created.json()) as {
      id: string
      code: string
      status: string
      deliveryType: string
      capacity: number
    }
    assert.equal(course.status, "draft")
    assert.equal(course.deliveryType, "online")
    assert.equal(course.capacity, 25)

    // BR-002: a duplicate course code is a deliberate 4xx.
    const duplicate = await request(
      "/api/v1/courses",
      admin.cookie,
      jsonPost({ code: "CRS-101", title: "Other", capacity: null })
    )
    assert.equal(duplicate.status, 400, await duplicate.clone().text())

    // A user without course-manage permission cannot create.
    const deniedCreate = await request(
      "/api/v1/courses",
      learner.cookie,
      jsonPost({ code: "CRS-999", title: "Nope" })
    )
    assert.equal(deniedCreate.status, 403, await deniedCreate.clone().text())

    // Two ordered modules with lessons carrying text, mandatory, sequential.
    const moduleA = await request(
      `/api/v1/courses/${course.id}/modules`,
      admin.cookie,
      jsonPost({ title: "Module A — Basics" })
    )
    assert.equal(moduleA.status, 201, await moduleA.clone().text())
    const moduleARow = (await moduleA.json()) as {
      id: string
      position: number
    }
    assert.equal(moduleARow.position, 1)

    const moduleB = await request(
      `/api/v1/courses/${course.id}/modules`,
      admin.cookie,
      jsonPost({ title: "Module B — Advanced" })
    )
    assert.equal(moduleB.status, 201, await moduleB.clone().text())
    const moduleBRow = (await moduleB.json()) as {
      id: string
      position: number
    }
    assert.equal(moduleBRow.position, 2)

    const lessonA1 = await request(
      `/api/v1/modules/${moduleARow.id}/lessons`,
      admin.cookie,
      jsonPost({
        title: "Safety overview",
        content: "Read the safety policy.",
        isMandatory: true,
        requireSequential: true,
      })
    )
    assert.equal(lessonA1.status, 201, await lessonA1.clone().text())

    const lessonA2 = await request(
      `/api/v1/modules/${moduleARow.id}/lessons`,
      admin.cookie,
      jsonPost({
        title: "Optional reading",
        content: "Extra material.",
        isMandatory: false,
        requireSequential: true,
      })
    )
    assert.equal(lessonA2.status, 201, await lessonA2.clone().text())

    const lessonB1 = await request(
      `/api/v1/modules/${moduleBRow.id}/lessons`,
      admin.cookie,
      jsonPost({
        title: "Incident reporting",
        content: "How to report incidents.",
        isMandatory: true,
        requireSequential: true,
      })
    )
    assert.equal(lessonB1.status, 201, await lessonB1.clone().text())

    // Ordering and per-lesson flags persist as authored.
    const detail = await request(`/api/v1/courses/${course.id}`, admin.cookie)
    assert.equal(detail.status, 200, await detail.clone().text())
    const detailBody = (await detail.json()) as {
      modules: Array<{
        id: string
        title: string
        position: number
        lessons: Array<{
          id: string
          title: string
          isMandatory: boolean
          requireSequential: boolean
          content: string
          position: number
        }>
      }>
    }
    assert.equal(detailBody.modules.length, 2)
    assert.deepEqual(
      detailBody.modules.map((m) => m.position),
      [1, 2]
    )
    const firstModule = detailBody.modules[0]!
    assert.deepEqual(
      firstModule.lessons.map((l) => l.position),
      [1, 2]
    )
    const mandatoryLesson = firstModule.lessons[0]!
    assert.equal(mandatoryLesson.isMandatory, true)
    assert.equal(mandatoryLesson.requireSequential, true)
    assert.equal(mandatoryLesson.content, "Read the safety policy.")
    assert.equal(firstModule.lessons[1]!.isMandatory, false)

    // A course with no mandatory lesson cannot be published.
    const empty = await request(
      "/api/v1/courses",
      admin.cookie,
      jsonPost({ code: "CRS-EMPTY", title: "Empty" })
    )
    const emptyCourse = (await empty.json()) as { id: string }
    const publishEmpty = await request(
      `/api/v1/courses/${emptyCourse.id}/publish`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(publishEmpty.status, 400, await publishEmpty.clone().text())

    // Publish the real course.
    const published = await request(
      `/api/v1/courses/${course.id}/publish`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(published.status, 201, await published.clone().text())
    assert.equal(
      ((await published.json()) as { status: string }).status,
      "published"
    )

    // A learner cannot publish.
    const deniedPublish = await request(
      `/api/v1/courses/${emptyCourse.id}/publish`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(deniedPublish.status, 403, await deniedPublish.clone().text())

    // Drafts are hidden from learners: only the published course is listed.
    const learnerList = await request("/api/v1/courses", learner.cookie)
    assert.equal(learnerList.status, 200, await learnerList.clone().text())
    const learnerListBody = (await learnerList.json()) as {
      items: Array<{ id: string; status: string }>
      total: number
    }
    assert.equal(learnerListBody.total, 1)
    assert.equal(learnerListBody.items[0]?.id, course.id)
    assert.equal(learnerListBody.items[0]?.status, "published")

    // A learner probing the draft by id gets 404, not 403 (no existence leak).
    const draftForLearner = await request(
      `/api/v1/courses/${emptyCourse.id}`,
      learner.cookie
    )
    assert.equal(
      draftForLearner.status,
      404,
      await draftForLearner.clone().text()
    )

    // The published course is learner-visible in detail with ordered lessons.
    const publishedForLearner = await request(
      `/api/v1/courses/${course.id}`,
      learner.cookie
    )
    assert.equal(
      publishedForLearner.status,
      200,
      await publishedForLearner.clone().text()
    )
    const learnerDetail = (await publishedForLearner.json()) as {
      modules: Array<{ lessons: Array<{ title: string }> }>
    }
    assert.equal(learnerDetail.modules[0]?.lessons[0]?.title, "Safety overview")

    // The admin list still shows drafts and the published course.
    const adminList = await request("/api/v1/courses?perPage=50", admin.cookie)
    const adminListBody = (await adminList.json()) as {
      items: Array<{ id: string }>
      total: number
    }
    assert.ok(
      adminListBody.items.some((item) => item.id === emptyCourse.id),
      "admin sees draft courses"
    )

    // Editing a course's fields updates it (authorized author).
    const patched = await request(
      `/api/v1/courses/${course.id}`,
      admin.cookie,
      jsonPatch({
        title: "Workplace Safety v2",
        description: null,
        capacity: 40,
      })
    )
    assert.equal(patched.status, 200, await patched.clone().text())
    const patchedBody = (await patched.json()) as {
      title: string
      capacity: number
    }
    assert.equal(patchedBody.title, "Workplace Safety v2")
    assert.equal(patchedBody.capacity, 40)

    // Archive moves a published course out of the learner's reach.
    const archived = await request(
      `/api/v1/courses/${course.id}/archive`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(archived.status, 201, await archived.clone().text())
    assert.equal(
      ((await archived.json()) as { status: string }).status,
      "archived"
    )
    const afterArchive = await request("/api/v1/courses", learner.cookie)
    assert.equal(((await afterArchive.json()) as { total: number }).total, 0)
  } finally {
    await app.close()
  }
})
