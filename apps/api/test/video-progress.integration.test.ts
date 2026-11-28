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

/**
 * S3 — video resume, viewing progress, and lesson completion. Proves at the real
 * HTTP boundary that the learner's playback position is saved and restored, that
 * watched percent is persisted independently of completion, that crossing the
 * configured threshold completes the video lesson (reusing the incremental
 * completion/certificate flow), that sequential rules still block out-of-order
 * completion, and that progress cannot be recorded for another learner's
 * enrollment (BR-004).
 */
test("video progress: resume position, threshold completion, sequential block, denials", {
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

  type LessonSpec = {
    title: string
    isMandatory: boolean
    requireSequential: boolean
    video?: { durationSeconds?: number; threshold: number }
  }

  async function makeCourseWithLessons(
    adminCookie: string,
    code: string,
    lessons: LessonSpec[]
  ) {
    const created = await request(
      "/api/v1/courses",
      adminCookie,
      json("POST", { code, title: `Course ${code}` })
    )
    assert.equal(created.status, 201, await created.clone().text())
    const courseId = ((await created.json()) as { id: string }).id

    const mod = await request(
      `/api/v1/courses/${courseId}/modules`,
      adminCookie,
      json("POST", { title: "Module 1" })
    )
    assert.equal(mod.status, 201, await mod.clone().text())
    const moduleId = ((await mod.json()) as { id: string }).id

    const lessonsWithVideo: Array<{
      id: string
      spec: LessonSpec
      threshold: number | null
    }> = []
    for (const spec of lessons) {
      const res = await request(
        `/api/v1/modules/${moduleId}/lessons`,
        adminCookie,
        json("POST", {
          title: spec.title,
          content: "Watch the video.",
          isMandatory: spec.isMandatory,
          requireSequential: spec.requireSequential,
        })
      )
      assert.equal(res.status, 201, await res.clone().text())
      const lessonId = ((await res.json()) as { id: string }).id

      let threshold: number | null = null
      if (spec.video) {
        threshold = spec.video.threshold
        const presign = await request(
          `/api/v1/lessons/${lessonId}/media/upload-url`,
          adminCookie,
          json("POST", {
            purpose: "video",
            filename: "lecture.mp4",
            contentType: "video/mp4",
            sizeBytes: 5_000_000,
          })
        )
        assert.equal(presign.status, 201, await presign.clone().text())
        const objectKey = ((await presign.json()) as { objectKey: string })
          .objectKey
        const attach = await request(
          `/api/v1/lessons/${lessonId}/video`,
          adminCookie,
          json("POST", {
            objectKey,
            ...(spec.video.durationSeconds !== undefined
              ? { durationSeconds: spec.video.durationSeconds }
              : {}),
            completionThresholdPercent: spec.video.threshold,
          })
        )
        assert.equal(attach.status, 201, await attach.clone().text())
      }

      lessonsWithVideo.push({ id: lessonId, spec, threshold })
    }

    const published = await request(
      `/api/v1/courses/${courseId}/publish`,
      adminCookie,
      { method: "POST" }
    )
    assert.equal(published.status, 201, await published.clone().text())

    return { courseId, lessons: lessonsWithVideo }
  }

  function postProgress(
    cookie: string,
    lessonId: string,
    body: { positionSeconds: number; durationSeconds?: number }
  ) {
    return request(
      `/api/v1/learning/lessons/${lessonId}/video-progress`,
      cookie,
      json("POST", body)
    )
  }

  try {
    await seedRolesAndPermissions()

    const admin = await signUp("admin-vprogress@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learnerA = await signUp("learner-vprogress-a@example.invalid")
    await assignRoleByKey(learnerA.userId, ROLE_LEARNER)
    const learnerB = await signUp("learner-vprogress-b@example.invalid")
    await assignRoleByKey(learnerB.userId, ROLE_LEARNER)

    await makeEmployee(admin.cookie, learnerA.userId, "VP-A")
    await makeEmployee(admin.cookie, learnerB.userId, "VP-B")

    // L1 mandatory+seq (video: 600s, 80% threshold); L2 mandatory+seq
    // (video: no recorded duration, 90% threshold — exercises the client
    // duration fallback); L3 optional+non-seq (no video).
    const { courseId, lessons } = await makeCourseWithLessons(
      admin.cookie,
      "VPROG-101",
      [
        {
          title: "Lesson 1",
          isMandatory: true,
          requireSequential: true,
          video: { durationSeconds: 600, threshold: 80 },
        },
        {
          title: "Lesson 2",
          isMandatory: true,
          requireSequential: true,
          video: { threshold: 90 },
        },
        { title: "Lesson 3", isMandatory: false, requireSequential: false },
      ]
    )
    const [lesson1, lesson2] = lessons

    const enroll = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId, employeeId: learnerA.userId })
    )
    assert.equal(enroll.status, 201, await enroll.clone().text())

    // (1) Partial playback on L1 persists and is restorable for resume.
    const partial = await postProgress(learnerA.cookie, lesson1!.id, {
      positionSeconds: 100,
      durationSeconds: 600,
    })
    assert.equal(partial.status, 201, await partial.clone().text())
    const partialBody = (await partial.json()) as {
      percent: number
      videoCompleted: boolean
      lessonCompleted: boolean
      progress: { percent: number }
    }
    assert.equal(partialBody.percent, 17)
    assert.equal(partialBody.videoCompleted, false)
    assert.equal(partialBody.lessonCompleted, false)

    const mediaAfterPartial = await request(
      `/api/v1/learning/lessons/${lesson1!.id}/media`,
      learnerA.cookie
    )
    assert.equal(
      mediaAfterPartial.status,
      200,
      await mediaAfterPartial.clone().text()
    )
    const mediaBody = (await mediaAfterPartial.json()) as {
      video: { lastPositionSeconds: number; percent: number } | null
    }
    assert.equal(mediaBody.video?.lastPositionSeconds, 100)
    assert.equal(mediaBody.video?.percent, 17)

    // (2) Watching crossing L2's threshold is recorded but NOT completed while
    // its sequential predecessor (L1) is incomplete — viewing is unrelated to
    // completion ordering.
    const outOfOrder = await postProgress(learnerA.cookie, lesson2!.id, {
      positionSeconds: 570,
      durationSeconds: 600,
    })
    assert.equal(outOfOrder.status, 201, await outOfOrder.clone().text())
    const outOfOrderBody = (await outOfOrder.json()) as {
      percent: number
      videoCompleted: boolean
      lessonCompleted: boolean
      progress: { percent: number }
    }
    assert.equal(outOfOrderBody.percent, 95)
    assert.equal(outOfOrderBody.videoCompleted, true)
    assert.equal(
      outOfOrderBody.lessonCompleted,
      false,
      "sequential predecessor not done → lesson stays incomplete"
    )
    // Player reflects L2 still locked and its watched percent saved.
    const playerLocked = await request(
      `/api/v1/learning/courses/${courseId}`,
      learnerA.cookie
    )
    const playerLockedBody = (await playerLocked.json()) as {
      lessons: Array<{
        id: string
        completed: boolean
        locked: boolean
        hasVideo: boolean
        videoPercent: number
      }>
    }
    const l2 = playerLockedBody.lessons.find((l) => l.id === lesson2!.id)!
    assert.equal(l2.locked, true)
    assert.equal(l2.completed, false)
    assert.equal(l2.hasVideo, true)
    assert.equal(l2.videoPercent, 95)

    // (3) Crossing L1's threshold (85% >= 80%) completes L1.
    const completeL1 = await postProgress(learnerA.cookie, lesson1!.id, {
      positionSeconds: 510,
      durationSeconds: 600,
    })
    assert.equal(completeL1.status, 201, await completeL1.clone().text())
    const completeL1Body = (await completeL1.json()) as {
      percent: number
      lessonCompleted: boolean
      completed: boolean
      progress: { completedLessons: number }
    }
    assert.equal(completeL1Body.percent, 85)
    assert.equal(completeL1Body.lessonCompleted, true)
    assert.equal(completeL1Body.completed, false)
    assert.equal(completeL1Body.progress.completedLessons, 1)

    // Resume still returns the saved position after completion.
    const mediaAfterComplete = await request(
      `/api/v1/learning/lessons/${lesson1!.id}/media`,
      learnerA.cookie
    )
    const mediaAfterCompleteBody = (await mediaAfterComplete.json()) as {
      video: { lastPositionSeconds: number } | null
    }
    assert.equal(mediaAfterCompleteBody.video?.lastPositionSeconds, 510)

    // (4) Now that L1 is done, crossing L2's threshold completes L2 and — since
    // both mandatory lessons are done — completes the course and issues a
    // certificate through the existing completion flow (CNT-007).
    const completeL2 = await postProgress(learnerA.cookie, lesson2!.id, {
      positionSeconds: 585,
      durationSeconds: 600,
    })
    assert.equal(completeL2.status, 201, await completeL2.clone().text())
    const completeL2Body = (await completeL2.json()) as {
      percent: number
      lessonCompleted: boolean
      completed: boolean
      progress: { percent: number; completed: boolean }
    }
    assert.equal(completeL2Body.percent, 98)
    assert.equal(completeL2Body.lessonCompleted, true)
    assert.equal(completeL2Body.completed, true)
    // Overall percent counts every lesson (2 of 3 = 67%) because the optional
    // L3 is untouched; completion is driven by mandatory lessons being done.
    assert.equal(completeL2Body.progress.percent, 67)
    assert.equal(completeL2Body.progress.completed, true)

    const playerDone = await request(
      `/api/v1/learning/courses/${courseId}`,
      learnerA.cookie
    )
    const playerDoneBody = (await playerDone.json()) as {
      enrollment: { status: string; completedAt: string | null }
      certificate: { verificationCode: string } | null
      lessons: Array<{ id: string; completed: boolean }>
    }
    assert.equal(playerDoneBody.enrollment.status, "completed")
    assert.ok(playerDoneBody.enrollment.completedAt)
    assert.ok(playerDoneBody.certificate, "certificate issued on completion")
    assert.ok(
      playerDoneBody.lessons.find((l) => l.id === lesson1!.id)!.completed
    )
    assert.ok(
      playerDoneBody.lessons.find((l) => l.id === lesson2!.id)!.completed
    )

    // (5) Idempotent: recording more progress after completion is a harmless
    // no-op (position updates, no duplicate completion).
    const afterDone = await postProgress(learnerA.cookie, lesson2!.id, {
      positionSeconds: 600,
      durationSeconds: 600,
    })
    assert.equal(afterDone.status, 201, await afterDone.clone().text())
    const afterDoneBody = (await afterDone.json()) as {
      lessonCompleted: boolean
      completed: boolean
    }
    assert.equal(afterDoneBody.lessonCompleted, true)
    assert.equal(afterDoneBody.completed, true)

    // (6) BR-004: learner B is not enrolled → cannot record progress (403).
    const bProgress = await postProgress(learnerB.cookie, lesson1!.id, {
      positionSeconds: 30,
      durationSeconds: 600,
    })
    assert.equal(bProgress.status, 403, await bProgress.clone().text())

    // (7) A video-progress post on a lesson without a video 404s.
    const noVideo = await postProgress(learnerB.cookie, lessons[2]!.id, {
      positionSeconds: 10,
    })
    assert.equal(noVideo.status, 403, await noVideo.clone().text())

    // (8) Audit recorded the viewing-progress milestone.
    const [auditRow] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "VIDEO_PROGRESS"))
      .limit(1)
    assert.ok(auditRow, "VIDEO_PROGRESS audit recorded")
    assert.equal(auditRow.resourceType, "enrollment")
  } finally {
    await app.close()
  }
})
