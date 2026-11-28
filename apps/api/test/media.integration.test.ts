import assert from "node:assert/strict"
import { test } from "node:test"

import { auditLog, db, organizationStorage } from "@et/db"
import { eq } from "drizzle-orm"

import { AppModule } from "../src/app.module.js"
import {
  assignRoleByKey,
  ROLE_ADMIN,
  ROLE_LEARNER,
  seedRolesAndPermissions,
} from "../src/authz/permissions.js"
import { startApp } from "./start-app.js"

test("media resources: upload, learner access, view-only, validation, denials", {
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

  async function makeCourseWithLesson(adminCookie: string, code: string) {
    const created = await request(
      "/api/v1/courses",
      adminCookie,
      json("POST", { code, title: `Course ${code}` })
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
    const lessonRow = (await lesson.json()) as { id: string }
    return { courseId: course.id, lessonId: lessonRow.id }
  }

  async function uploadResource(
    adminCookie: string,
    lessonId: string,
    body: Record<string, unknown>
  ) {
    return await request(
      `/api/v1/lessons/${lessonId}/media/upload-url`,
      adminCookie,
      json("POST", body)
    )
  }

  try {
    await seedRolesAndPermissions()
    // Small quota so an over-quota upload is easy to trigger deterministically.
    await db
      .insert(organizationStorage)
      .values({ id: "default", quotaBytes: 2 * 1024 * 1024 })
      .onConflictDoUpdate({
        target: organizationStorage.id,
        set: { quotaBytes: 2 * 1024 * 1024 },
      })

    const admin = await signUp("admin-media@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learnerA = await signUp("learner-media-a@example.invalid")
    await assignRoleByKey(learnerA.userId, ROLE_LEARNER)
    const learnerB = await signUp("learner-media-b@example.invalid")
    await assignRoleByKey(learnerB.userId, ROLE_LEARNER)

    await makeEmployee(admin.cookie, learnerA.userId, "E-MEDIA-A")
    await makeEmployee(admin.cookie, learnerB.userId, "E-MEDIA-B")

    const { courseId, lessonId } = await makeCourseWithLesson(
      admin.cookie,
      "MEDIA-101"
    )

    // Upload + confirm a PDF resource (download-allowed).
    const pdfUpload = await uploadResource(admin.cookie, lessonId, {
      purpose: "resource",
      kind: "document",
      filename: "guide.pdf",
      contentType: "application/pdf",
      sizeBytes: 1000,
    })
    assert.equal(pdfUpload.status, 201, await pdfUpload.clone().text())
    const pdfUploadBody = (await pdfUpload.json()) as { objectKey: string }
    assert.ok(pdfUploadBody.objectKey)

    const pdfCreate = await request(
      `/api/v1/lessons/${lessonId}/resources`,
      admin.cookie,
      json("POST", {
        objectKey: pdfUploadBody.objectKey,
        kind: "document",
        title: "Learner Guide",
        downloadAllowed: true,
      })
    )
    assert.equal(pdfCreate.status, 201, await pdfCreate.clone().text())
    const pdfResource = (await pdfCreate.json()) as {
      id: string
      downloadAllowed: boolean
    }
    assert.equal(pdfResource.downloadAllowed, true)

    // Upload + confirm a view-only image resource.
    const imgUpload = await uploadResource(admin.cookie, lessonId, {
      purpose: "resource",
      kind: "image",
      filename: "diagram.png",
      contentType: "image/png",
      sizeBytes: 2000,
    })
    assert.equal(imgUpload.status, 201, await imgUpload.clone().text())
    const imgObjectKey = ((await imgUpload.json()) as { objectKey: string })
      .objectKey
    const imgCreate = await request(
      `/api/v1/lessons/${lessonId}/resources`,
      admin.cookie,
      json("POST", {
        objectKey: imgObjectKey,
        kind: "image",
        title: "Diagram",
        downloadAllowed: false,
      })
    )
    assert.equal(imgCreate.status, 201, await imgCreate.clone().text())
    const imgResource = (await imgCreate.json()) as { id: string }

    // Publish, then enroll learner A.
    const published = await request(
      `/api/v1/courses/${courseId}/publish`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(published.status, 201, await published.clone().text())
    const enrolled = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId, employeeId: learnerA.userId })
    )
    assert.equal(enrolled.status, 201, await enrolled.clone().text())

    // Learner A sees both resources with signed URLs and no object keys.
    const media = await request(
      `/api/v1/learning/lessons/${lessonId}/media`,
      learnerA.cookie
    )
    assert.equal(media.status, 200, await media.clone().text())
    const mediaBody = (await media.json()) as {
      video: unknown
      resources: Array<{
        id: string
        downloadAllowed: boolean
        url: string
        objectKey?: string
      }>
    }
    assert.equal(mediaBody.video, null)
    assert.equal(mediaBody.resources.length, 2)
    for (const resource of mediaBody.resources) {
      assert.ok(resource.url.includes("disposition="))
      assert.equal(resource.objectKey, undefined)
    }
    const pdfInList = mediaBody.resources.find((r) => r.id === pdfResource.id)
    assert.ok(pdfInList?.url.includes("attachment"))
    const imgInList = mediaBody.resources.find((r) => r.id === imgResource.id)
    assert.ok(imgInList?.url.includes("inline"))

    // Resource URL honors download vs view-only disposition.
    const pdfUrl = await request(
      `/api/v1/learning/resources/${pdfResource.id}/url`,
      learnerA.cookie
    )
    assert.equal(pdfUrl.status, 200, await pdfUrl.clone().text())
    assert.equal(
      ((await pdfUrl.json()) as { disposition: string }).disposition,
      "attachment"
    )
    const imgUrl = await request(
      `/api/v1/learning/resources/${imgResource.id}/url`,
      learnerA.cookie
    )
    assert.equal(
      ((await imgUrl.json()) as { disposition: string }).disposition,
      "inline"
    )

    // Learner B is not enrolled: media and resource URL are denied (403).
    const bMedia = await request(
      `/api/v1/learning/lessons/${lessonId}/media`,
      learnerB.cookie
    )
    assert.equal(bMedia.status, 403, await bMedia.clone().text())
    const bUrl = await request(
      `/api/v1/learning/resources/${pdfResource.id}/url`,
      learnerB.cookie
    )
    assert.equal(bUrl.status, 403, await bUrl.clone().text())

    // Learner cannot author media (no Course update).
    const learnerUpload = await uploadResource(learnerA.cookie, lessonId, {
      purpose: "resource",
      kind: "document",
      filename: "x.pdf",
      contentType: "application/pdf",
      sizeBytes: 10,
    })
    assert.equal(learnerUpload.status, 403, await learnerUpload.clone().text())

    // Validation: unsupported type is rejected.
    const badType = await uploadResource(admin.cookie, lessonId, {
      purpose: "resource",
      kind: "document",
      filename: "evil.exe",
      contentType: "application/x-msdownload",
      sizeBytes: 10,
    })
    assert.equal(badType.status, 400, await badType.clone().text())

    // Validation: file larger than the per-file limit is rejected.
    const tooBig = await uploadResource(admin.cookie, lessonId, {
      purpose: "resource",
      kind: "document",
      filename: "huge.pdf",
      contentType: "application/pdf",
      sizeBytes: 101 * 1024 * 1024,
    })
    assert.equal(tooBig.status, 400, await tooBig.clone().text())

    // Quota: an upload exceeding the (2 MB) quota is rejected.
    const overQuota = await uploadResource(admin.cookie, lessonId, {
      purpose: "resource",
      kind: "document",
      filename: "big.pdf",
      contentType: "application/pdf",
      sizeBytes: 2 * 1024 * 1024,
    })
    assert.equal(overQuota.status, 400, await overQuota.clone().text())

    // Audit: the resource upload was recorded.
    const [auditRow] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "MEDIA_UPLOADED"))
      .limit(1)
    assert.ok(auditRow, "MEDIA_UPLOADED audit recorded")
    assert.equal(auditRow.resourceType, "course")
  } finally {
    await app.close()
  }
})
