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

test("assessments: author, attempt, auto/manual grade, release, completion gate", {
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

  try {
    await seedRolesAndPermissions()

    const admin = await signUp("admin-assess@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learner = await signUp("learner-assess@example.invalid")
    await assignRoleByKey(learner.userId, ROLE_LEARNER)
    const outsider = await signUp("outsider-assess@example.invalid")
    await assignRoleByKey(outsider.userId, ROLE_LEARNER)

    const employeeRes = await request(
      "/api/v1/employees",
      admin.cookie,
      json("POST", {
        employeeNumber: "EA-001",
        userId: learner.userId,
      })
    )
    assert.equal(employeeRes.status, 201, await employeeRes.clone().text())

    const outsiderEmployee = await request(
      "/api/v1/employees",
      admin.cookie,
      json("POST", {
        employeeNumber: "EA-002",
        userId: outsider.userId,
      })
    )
    assert.equal(
      outsiderEmployee.status,
      201,
      await outsiderEmployee.clone().text()
    )

    const courseRes = await request(
      "/api/v1/courses",
      admin.cookie,
      json("POST", {
        code: "ASSESS-1",
        title: "Assessed Course",
        enrollmentMode: "invite_only",
      })
    )
    assert.equal(courseRes.status, 201, await courseRes.clone().text())
    const course = (await courseRes.json()) as { id: string }

    const modRes = await request(
      `/api/v1/courses/${course.id}/modules`,
      admin.cookie,
      json("POST", { title: "Module 1" })
    )
    const mod = (await modRes.json()) as { id: string }
    const lessonRes = await request(
      `/api/v1/modules/${mod.id}/lessons`,
      admin.cookie,
      json("POST", {
        title: "Lesson 1",
        content: "Read me.",
        isMandatory: true,
      })
    )
    const lesson = (await lessonRes.json()) as { id: string }

    const assessmentRes = await request(
      `/api/v1/courses/${course.id}/assessments`,
      admin.cookie,
      json("POST", {
        title: "Required quiz",
        requiredForCompletion: true,
        passingScorePercent: 70,
        maxAttempts: 3,
        questions: [
          {
            type: "multiple_choice",
            prompt: "2+2?",
            marks: 1,
            options: [{ label: "3" }, { label: "4" }],
            correctOptionIndex: 1,
          },
          {
            type: "true_false",
            prompt: "Sky is blue?",
            marks: 1,
            correctBoolean: true,
          },
          {
            type: "short_answer",
            prompt: "Name a primary color.",
            marks: 2,
          },
        ],
      })
    )
    assert.equal(
      assessmentRes.status,
      201,
      await assessmentRes.clone().text()
    )
    const assessment = (await assessmentRes.json()) as {
      id: string
      questions: Array<{
        id: string
        type: string
        options: Array<{ id: string }>
        correctOptionId?: string
      }>
    }
    assert.equal(assessment.questions.length, 3)
    const mcq = assessment.questions[0]!
    const tf = assessment.questions[1]!
    const essay = assessment.questions[2]!
    const correctOptionId = mcq.options[1]!.id

    const published = await request(
      `/api/v1/courses/${course.id}/publish`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(published.status, 201, await published.clone().text())

    const enroll = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: course.id, employeeId: learner.userId })
    )
    assert.equal(enroll.status, 201, await enroll.clone().text())

    const deniedStart = await request(
      `/api/v1/learning/assessments/${assessment.id}/attempts`,
      outsider.cookie,
      { method: "POST" }
    )
    assert.equal(deniedStart.status, 403)

    const start = await request(
      `/api/v1/learning/assessments/${assessment.id}/attempts`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(start.status, 201, await start.clone().text())
    const attempt = (await start.json()) as {
      id: string
      status: string
      assessment: { questions: unknown[] }
    }
    assert.equal(attempt.status, "in_progress")
    assert.ok(!("correctOptionId" in (attempt.assessment.questions[0] as object)))

    const save = await request(
      `/api/v1/learning/attempts/${attempt.id}/answers`,
      learner.cookie,
      json("PATCH", {
        answers: [
          {
            questionId: mcq.id,
            selectedOptionId: correctOptionId,
          },
          { questionId: tf.id, booleanAnswer: true },
          { questionId: essay.id, textAnswer: "Red" },
        ],
      })
    )
    assert.equal(save.status, 200, await save.clone().text())

    const submit = await request(
      `/api/v1/learning/attempts/${attempt.id}/submit`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(submit.status, 201, await submit.clone().text())
    const submitted = (await submit.json()) as {
      status: string
      scorePercent: number | null
      passed: boolean | null
    }
    assert.equal(submitted.status, "pending_manual_grading")
    assert.equal(submitted.scorePercent, null)

    // Peer must not read answers via idempotent re-submit (Bugbot IDOR).
    const idor = await request(
      `/api/v1/learning/attempts/${attempt.id}/submit`,
      outsider.cookie,
      { method: "POST" }
    )
    assert.equal(idor.status, 403)

    // Learners with published-course read must not access instructor GET routes.
    const deniedDetail = await request(
      `/api/v1/assessments/${assessment.id}`,
      learner.cookie
    )
    assert.equal(deniedDetail.status, 403)
    const deniedAttempts = await request(
      `/api/v1/assessments/${assessment.id}/attempts`,
      learner.cookie
    )
    assert.equal(deniedAttempts.status, 403)
    const deniedAttempt = await request(
      `/api/v1/assessments/attempts/${attempt.id}`,
      learner.cookie
    )
    assert.equal(deniedAttempt.status, 403)

    const completeLessonEarly = await request(
      `/api/v1/learning/lessons/${lesson.id}/complete`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(
      completeLessonEarly.status,
      201,
      await completeLessonEarly.clone().text()
    )
    const early = (await completeLessonEarly.json()) as { completed: boolean }
    assert.equal(early.completed, false)

    const grade = await request(
      `/api/v1/assessments/attempts/${attempt.id}/grade`,
      admin.cookie,
      json("POST", {
        answers: [{ questionId: essay.id, marksAwarded: 2, feedback: "Good" }],
      })
    )
    assert.equal(grade.status, 201, await grade.clone().text())
    const graded = (await grade.json()) as {
      status: string
      scorePercent: number
      passed: boolean
    }
    assert.equal(graded.status, "graded")
    assert.equal(graded.scorePercent, 100)
    assert.equal(graded.passed, true)

    const learnerBeforeRelease = await request(
      `/api/v1/learning/assessments/${assessment.id}`,
      learner.cookie
    )
    const beforeRelease = (await learnerBeforeRelease.json()) as {
      attempts: Array<{ scorePercent: number | null; status: string }>
    }
    const gradedSummary = beforeRelease.attempts.find(
      (item) => item.status === "graded"
    )
    assert.ok(gradedSummary)
    assert.equal(gradedSummary.scorePercent, null)

    const release = await request(
      `/api/v1/assessments/attempts/${attempt.id}/release`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(release.status, 201, await release.clone().text())
    const released = (await release.json()) as {
      status: string
      scorePercent: number
      passed: boolean
    }
    assert.equal(released.status, "released")
    assert.equal(released.passed, true)

    const courseAfter = await request(
      `/api/v1/learning/courses/${course.id}`,
      learner.cookie
    )
    assert.equal(courseAfter.status, 200, await courseAfter.clone().text())
    const player = (await courseAfter.json()) as {
      enrollment: { status: string }
      certificate: { id: string } | null
    }
    assert.equal(player.enrollment.status, "completed")
    assert.ok(player.certificate)

    // Failing path: new course where released fail blocks completion.
    const failCourseRes = await request(
      "/api/v1/courses",
      admin.cookie,
      json("POST", {
        code: "ASSESS-FAIL",
        title: "Fail Gate Course",
        enrollmentMode: "invite_only",
      })
    )
    const failCourse = (await failCourseRes.json()) as { id: string }
    const failMod = (await (
      await request(
        `/api/v1/courses/${failCourse.id}/modules`,
        admin.cookie,
        json("POST", { title: "M" })
      )
    ).json()) as { id: string }
    const failLesson = (await (
      await request(
        `/api/v1/modules/${failMod.id}/lessons`,
        admin.cookie,
        json("POST", { title: "L", content: "x", isMandatory: true })
      )
    ).json()) as { id: string }
    const failAssessmentRes = await request(
      `/api/v1/courses/${failCourse.id}/assessments`,
      admin.cookie,
      json("POST", {
        title: "Hard quiz",
        requiredForCompletion: true,
        passingScorePercent: 100,
        questions: [
          {
            type: "true_false",
            prompt: "Always true?",
            marks: 1,
            correctBoolean: true,
          },
        ],
      })
    )
    const failAssessment = (await failAssessmentRes.json()) as {
      id: string
      questions: Array<{ id: string }>
    }
    await request(`/api/v1/courses/${failCourse.id}/publish`, admin.cookie, {
      method: "POST",
    })
    await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: failCourse.id, employeeId: learner.userId })
    )
    const failStart = await request(
      `/api/v1/learning/assessments/${failAssessment.id}/attempts`,
      learner.cookie,
      { method: "POST" }
    )
    const failAttempt = (await failStart.json()) as { id: string }
    await request(
      `/api/v1/learning/attempts/${failAttempt.id}/answers`,
      learner.cookie,
      json("PATCH", {
        answers: [
          {
            questionId: failAssessment.questions[0]!.id,
            booleanAnswer: false,
          },
        ],
      })
    )
    await request(
      `/api/v1/learning/attempts/${failAttempt.id}/submit`,
      learner.cookie,
      { method: "POST" }
    )
    await request(
      `/api/v1/assessments/attempts/${failAttempt.id}/release`,
      admin.cookie,
      { method: "POST" }
    )
    const failComplete = await request(
      `/api/v1/learning/lessons/${failLesson.id}/complete`,
      learner.cookie,
      { method: "POST" }
    )
    const failResult = (await failComplete.json()) as { completed: boolean }
    assert.equal(failResult.completed, false)
  } finally {
    await app.close()
  }
})
