import assert from "node:assert/strict"
import { test } from "node:test"

import { auditLog, db } from "@et/db"
import { eq } from "drizzle-orm"

import { AppModule } from "../src/app.module.js"
import {
  assignRoleByKey,
  ROLE_ADMIN,
  ROLE_LEARNER,
  seedRolesAndPermissions,
} from "../src/authz/permissions.js"
import { startApp } from "./start-app.js"

test("video lessons: attach, captions/renditions, streaming, denials, edit lock", {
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
    assert.equal(mod.status, 201, await mod.clone().text())
    const modRow = (await mod.json()) as { id: string }
    const lesson = await request(
      `/api/v1/modules/${modRow.id}/lessons`,
      adminCookie,
      json("POST", { title: "Lesson 1", content: "Watch.", isMandatory: true })
    )
    assert.equal(lesson.status, 201, await lesson.clone().text())
    const lessonRow = (await lesson.json()) as { id: string }
    return { courseId: course.id, lessonId: lessonRow.id }
  }

  async function videoUploadUrl(
    cookie: string,
    lessonId: string,
    body: Record<string, unknown>
  ) {
    return await request(
      `/api/v1/lessons/${lessonId}/media/upload-url`,
      cookie,
      json("POST", body)
    )
  }

  try {
    await seedRolesAndPermissions()

    const admin = await signUp("admin-video@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learnerA = await signUp("learner-video-a@example.invalid")
    await assignRoleByKey(learnerA.userId, ROLE_LEARNER)
    const learnerB = await signUp("learner-video-b@example.invalid")
    await assignRoleByKey(learnerB.userId, ROLE_LEARNER)

    await makeEmployee(admin.cookie, learnerA.userId, "E-VIDEO-A")
    await makeEmployee(admin.cookie, learnerB.userId, "E-VIDEO-B")

    const { courseId, lessonId } = await makeCourseWithLesson(
      admin.cookie,
      "VIDEO-101"
    )

    // Presign + attach a video to the draft lesson.
    const presign = await videoUploadUrl(admin.cookie, lessonId, {
      purpose: "video",
      filename: "lecture.mp4",
      contentType: "video/mp4",
      sizeBytes: 5_000_000,
    })
    assert.equal(presign.status, 201, await presign.clone().text())
    const objectKey = ((await presign.json()) as { objectKey: string })
      .objectKey
    assert.ok(objectKey.startsWith("videos/"))

    const created = await request(
      `/api/v1/lessons/${lessonId}/video`,
      admin.cookie,
      json("POST", {
        objectKey,
        durationSeconds: 600,
        completionThresholdPercent: 80,
      })
    )
    assert.equal(created.status, 201, await created.clone().text())
    const video = (await created.json()) as {
      id: string
      completionThresholdPercent: number
      mimeType: string
    }
    assert.equal(video.completionThresholdPercent, 80)
    assert.equal(video.mimeType, "video/mp4")

    // Only one video per lesson: a second attach is rejected.
    const second = await request(
      `/api/v1/lessons/${lessonId}/video`,
      admin.cookie,
      json("POST", { objectKey })
    )
    assert.equal(second.status, 400, await second.clone().text())

    // Replace on a draft course: remove then attach a fresh video.
    const removed = await request(
      `/api/v1/lessons/${lessonId}/video`,
      admin.cookie,
      { method: "DELETE" }
    )
    assert.equal(removed.status, 200, await removed.clone().text())
    const presign2 = await videoUploadUrl(admin.cookie, lessonId, {
      purpose: "video",
      filename: "lecture2.webm",
      contentType: "video/webm",
      sizeBytes: 6_000_000,
    })
    assert.equal(presign2.status, 201, await presign2.clone().text())
    const objectKey2 = ((await presign2.json()) as { objectKey: string })
      .objectKey
    const reAdded = await request(
      `/api/v1/lessons/${lessonId}/video`,
      admin.cookie,
      json("POST", { objectKey: objectKey2, durationSeconds: 600 })
    )
    assert.equal(reAdded.status, 201, await reAdded.clone().text())

    // Attach a subtitle track.
    const capPresign = await request(
      `/api/v1/lessons/${lessonId}/video/captions/upload-url`,
      admin.cookie,
      json("POST", {
        language: "en",
        label: "English",
        filename: "en.vtt",
        sizeBytes: 512,
      })
    )
    assert.equal(capPresign.status, 201, await capPresign.clone().text())
    const capKey = ((await capPresign.json()) as { objectKey: string })
      .objectKey
    const capCreate = await request(
      `/api/v1/lessons/${lessonId}/video/captions`,
      admin.cookie,
      json("POST", { objectKey: capKey, language: "en", label: "English" })
    )
    assert.equal(capCreate.status, 201, await capCreate.clone().text())
    // Duplicate language is rejected.
    const capDup = await request(
      `/api/v1/lessons/${lessonId}/video/captions`,
      admin.cookie,
      json("POST", { objectKey: capKey, language: "en", label: "English" })
    )
    assert.equal(capDup.status, 400, await capDup.clone().text())

    // Attach an alternate resolution.
    const rendPresign = await request(
      `/api/v1/lessons/${lessonId}/video/renditions/upload-url`,
      admin.cookie,
      json("POST", {
        label: "720p",
        heightPx: 720,
        filename: "720.mp4",
        sizeBytes: 3_000_000,
      })
    )
    assert.equal(rendPresign.status, 201, await rendPresign.clone().text())
    const rendKey = ((await rendPresign.json()) as { objectKey: string })
      .objectKey
    const rendCreate = await request(
      `/api/v1/lessons/${lessonId}/video/renditions`,
      admin.cookie,
      json("POST", { objectKey: rendKey, label: "720p", heightPx: 720 })
    )
    assert.equal(rendCreate.status, 201, await rendCreate.clone().text())

    // Validation: disallowed video type at upload-url.
    const badType = await videoUploadUrl(admin.cookie, lessonId, {
      purpose: "video",
      filename: "evil.exe",
      contentType: "application/x-msdownload",
      sizeBytes: 10,
    })
    assert.equal(badType.status, 400, await badType.clone().text())

    // Validation: over the 2GB per-file limit.
    const tooBig = await videoUploadUrl(admin.cookie, lessonId, {
      purpose: "video",
      filename: "huge.mp4",
      contentType: "video/mp4",
      sizeBytes: 2 * 1024 * 1024 * 1024 + 1,
    })
    assert.equal(tooBig.status, 400, await tooBig.clone().text())

    // A learner (no Course update) cannot author a video.
    const learnerAuthor = await videoUploadUrl(learnerA.cookie, lessonId, {
      purpose: "video",
      filename: "x.mp4",
      contentType: "video/mp4",
      sizeBytes: 10,
    })
    assert.equal(learnerAuthor.status, 403, await learnerAuthor.clone().text())

    // Authoring detail exposes the lesson video (with caption/rendition summary).
    const detail = await request(`/api/v1/courses/${courseId}`, admin.cookie)
    assert.equal(detail.status, 200, await detail.clone().text())
    const detailBody = (await detail.json()) as {
      modules: Array<{
        lessons: Array<{ video: unknown; resources: unknown[] }>
      }>
    }
    const lessonVideo = detailBody.modules[0]?.lessons[0]?.video as {
      captionCount: number
      renditions: unknown[]
    }
    assert.equal(lessonVideo.captionCount, 1)
    assert.equal(lessonVideo.renditions.length, 1)

    // Publish and enroll learner A.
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

    // Learner A: lesson media exposes a signed stream URL + caption/rendition
    // URLs and never the object keys.
    const media = await request(
      `/api/v1/learning/lessons/${lessonId}/media`,
      learnerA.cookie
    )
    assert.equal(media.status, 200, await media.clone().text())
    const mediaBody = (await media.json()) as {
      video: {
        streamUrl: string
        mimeType: string
        completionThresholdPercent: number
        captions: Array<{ language: string; url: string; objectKey?: string }>
        renditions: Array<{ label: string; url: string }>
        objectKey?: string
      } | null
      resources: unknown[]
    }
    assert.ok(mediaBody.video, "learner sees a video")
    assert.ok(
      decodeURIComponent(mediaBody.video?.streamUrl ?? "").includes("videos/")
    )
    assert.equal(mediaBody.video?.objectKey, undefined)
    assert.equal(mediaBody.video?.captions.length, 1)
    assert.ok(mediaBody.video?.captions[0]?.url.includes("disposition=inline"))
    assert.equal(mediaBody.video?.captions[0]?.objectKey, undefined)
    assert.equal(mediaBody.video?.renditions.length, 1)
    assert.equal(mediaBody.video?.renditions[0]?.label, "720p")

    // Learner A: a dedicated stream URL endpoint also resolves.
    const streamUrl = await request(
      `/api/v1/learning/lessons/${lessonId}/video/stream-url`,
      learnerA.cookie
    )
    assert.equal(streamUrl.status, 200, await streamUrl.clone().text())
    assert.ok(
      decodeURIComponent(
        ((await streamUrl.json()) as { streamUrl: string }).streamUrl
      ).includes("videos/")
    )

    // Learner B is not enrolled: media and stream URL are denied at the backend.
    const bMedia = await request(
      `/api/v1/learning/lessons/${lessonId}/media`,
      learnerB.cookie
    )
    assert.equal(bMedia.status, 403, await bMedia.clone().text())
    const bStream = await request(
      `/api/v1/learning/lessons/${lessonId}/video/stream-url`,
      learnerB.cookie
    )
    assert.equal(bStream.status, 403, await bStream.clone().text())

    // Once enrolled, media edits are locked (BR-017): remove + upload denied.
    const lockedRemove = await request(
      `/api/v1/lessons/${lessonId}/video`,
      admin.cookie,
      { method: "DELETE" }
    )
    assert.equal(lockedRemove.status, 400, await lockedRemove.clone().text())
    const lockedUpload = await videoUploadUrl(admin.cookie, lessonId, {
      purpose: "video",
      filename: "late.mp4",
      contentType: "video/mp4",
      sizeBytes: 10,
    })
    assert.equal(lockedUpload.status, 400, await lockedUpload.clone().text())

    // Audit: the video upload was recorded.
    const [auditRow] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "VIDEO_UPLOADED"))
      .limit(1)
    assert.ok(auditRow, "VIDEO_UPLOADED audit recorded")
    assert.equal(auditRow.resourceType, "course")
  } finally {
    await app.close()
  }
})
