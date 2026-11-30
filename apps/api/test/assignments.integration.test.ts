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

test("assignments: create, submit, grade, late reject, completion gate", {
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

    const admin = await signUp("admin-assign@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learner = await signUp("learner-assign@example.invalid")
    await assignRoleByKey(learner.userId, ROLE_LEARNER)
    const outsider = await signUp("outsider-assign@example.invalid")
    await assignRoleByKey(outsider.userId, ROLE_LEARNER)

    const employeeRes = await request(
      "/api/v1/employees",
      admin.cookie,
      json("POST", {
        employeeNumber: "AS-001",
        userId: learner.userId,
      })
    )
    assert.equal(employeeRes.status, 201, await employeeRes.clone().text())
    await request(
      "/api/v1/employees",
      admin.cookie,
      json("POST", {
        employeeNumber: "AS-002",
        userId: outsider.userId,
      })
    )

    const courseRes = await request(
      "/api/v1/courses",
      admin.cookie,
      json("POST", {
        code: "ASSIGN-1",
        title: "Assignment Course",
        enrollmentMode: "invite_only",
      })
    )
    assert.equal(courseRes.status, 201, await courseRes.clone().text())
    const course = (await courseRes.json()) as { id: string }

    const mod = (await (
      await request(
        `/api/v1/courses/${course.id}/modules`,
        admin.cookie,
        json("POST", { title: "Module 1" })
      )
    ).json()) as { id: string }
    const lesson = (await (
      await request(
        `/api/v1/modules/${mod.id}/lessons`,
        admin.cookie,
        json("POST", {
          title: "Lesson 1",
          content: "Read me.",
          isMandatory: true,
        })
      )
    ).json()) as { id: string }

    const futureDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    const assignmentRes = await request(
      `/api/v1/courses/${course.id}/assignments`,
      admin.cookie,
      json("POST", {
        title: "Essay PDF",
        instructions: "Upload a short PDF reflection.",
        deadlineAt: futureDeadline.toISOString(),
        maxMarks: 10,
        allowLate: false,
        requiredForCompletion: true,
        acceptMimeTypes: ["application/pdf"],
      })
    )
    assert.equal(assignmentRes.status, 201, await assignmentRes.clone().text())
    const assignment = (await assignmentRes.json()) as {
      id: string
      requiredForCompletion: boolean
    }
    assert.equal(assignment.requiredForCompletion, true)

    await request(`/api/v1/courses/${course.id}/publish`, admin.cookie, {
      method: "POST",
    })
    const enroll = await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: course.id, employeeId: learner.userId })
    )
    assert.equal(enroll.status, 201, await enroll.clone().text())

    const deniedSubmit = await request(
      `/api/v1/learning/assignments/${assignment.id}/submission`,
      outsider.cookie,
      json("PUT", { textAnswer: "Nope" })
    )
    assert.equal(deniedSubmit.status, 403)

    // Managers have coarse Enrollment update for approve/reject but must not
    // bind another learner's enrollment on learning submit paths.
    const manager = await signUp("manager-assign@example.invalid")
    await assignRoleByKey(manager.userId, ROLE_MANAGER)
    await request(
      "/api/v1/employees",
      admin.cookie,
      json("POST", {
        employeeNumber: "MA-MGR",
        userId: manager.userId,
      })
    )
    const managerSubmit = await request(
      `/api/v1/learning/assignments/${assignment.id}/submission`,
      manager.cookie,
      json("PUT", { textAnswer: "Manager should not submit for learner" })
    )
    assert.equal(managerSubmit.status, 403)

    // Learners with published-course read must not access instructor GET routes.
    const deniedDetail = await request(
      `/api/v1/assignments/${assignment.id}`,
      learner.cookie
    )
    assert.equal(deniedDetail.status, 403)
    const deniedSubmissions = await request(
      `/api/v1/assignments/${assignment.id}/submissions`,
      learner.cookie
    )
    assert.equal(deniedSubmissions.status, 403)

    const badType = await request(
      `/api/v1/learning/assignments/${assignment.id}/submission/upload-url`,
      learner.cookie,
      json("POST", {
        filename: "notes.txt",
        contentType: "text/plain",
        sizeBytes: 12,
      })
    )
    assert.equal(badType.status, 400)

    const uploadUrl = await request(
      `/api/v1/learning/assignments/${assignment.id}/submission/upload-url`,
      learner.cookie,
      json("POST", {
        filename: "reflection.pdf",
        contentType: "application/pdf",
        sizeBytes: 24,
      })
    )
    assert.equal(uploadUrl.status, 201, await uploadUrl.clone().text())
    const upload = (await uploadUrl.json()) as {
      uploadUrl: string
      objectKey: string
    }
    assert.ok(
      upload.objectKey.startsWith(
        `assignments/${assignment.id}/${learner.userId}/`
      )
    )

    const submit = await request(
      `/api/v1/learning/assignments/${assignment.id}/submission`,
      learner.cookie,
      json("PUT", {
        textAnswer: "My reflection",
        objectKey: upload.objectKey,
      })
    )
    assert.equal(submit.status, 200, await submit.clone().text())
    const submission = (await submit.json()) as {
      id: string
      status: string
      objectKey: string | null
    }
    assert.equal(submission.status, "submitted")
    assert.equal(submission.objectKey, upload.objectKey)

    // Same objectKey cannot be claimed by another enrollment's submission.
    const peer = await signUp("peer-assign@example.invalid")
    await assignRoleByKey(peer.userId, ROLE_LEARNER)
    await request(
      "/api/v1/employees",
      admin.cookie,
      json("POST", {
        employeeNumber: "AS-PEER",
        userId: peer.userId,
      })
    )
    await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: course.id, employeeId: peer.userId })
    )
    const peerReuse = await request(
      `/api/v1/learning/assignments/${assignment.id}/submission`,
      peer.cookie,
      json("PUT", {
        textAnswer: "Peer reuse",
        objectKey: upload.objectKey,
      })
    )
    assert.equal(peerReuse.status, 400)

    const learnerFile = await request(
      `/api/v1/learning/assignments/${assignment.id}/submission/file-url`,
      learner.cookie
    )
    assert.equal(learnerFile.status, 200, await learnerFile.clone().text())
    const learnerFileBody = (await learnerFile.json()) as { url: string }
    assert.ok(learnerFileBody.url)

    const instructorFile = await request(
      `/api/v1/assignments/${assignment.id}/submissions/${submission.id}/file-url`,
      admin.cookie
    )
    assert.equal(
      instructorFile.status,
      200,
      await instructorFile.clone().text()
    )

    const deniedFile = await request(
      `/api/v1/assignments/${assignment.id}/submissions/${submission.id}/file-url`,
      learner.cookie
    )
    assert.equal(deniedFile.status, 403)

    const completeLesson = await request(
      `/api/v1/learning/lessons/${lesson.id}/complete`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(
      completeLesson.status,
      201,
      await completeLesson.clone().text()
    )
    const early = (await completeLesson.json()) as { completed: boolean }
    assert.equal(early.completed, false)

    const grade = await request(
      `/api/v1/assignments/${assignment.id}/submissions/${submission.id}/grade`,
      admin.cookie,
      json("POST", { gradeMarks: 8, feedback: "Solid work." })
    )
    assert.equal(grade.status, 201, await grade.clone().text())
    const graded = (await grade.json()) as {
      status: string
      gradeMarks: number
      feedback: string | null
    }
    assert.equal(graded.status, "graded")
    assert.equal(graded.gradeMarks, 8)
    assert.equal(graded.feedback, "Solid work.")

    const courseAfter = await request(
      `/api/v1/learning/courses/${course.id}`,
      learner.cookie
    )
    assert.equal(courseAfter.status, 200, await courseAfter.clone().text())
    const player = (await courseAfter.json()) as {
      enrollment: { status: string }
      certificate: { id: string } | null
      assignments: Array<{ submissionStatus: string | null }>
    }
    assert.equal(player.enrollment.status, "completed")
    assert.ok(player.certificate)
    assert.equal(player.assignments[0]?.submissionStatus, "graded")

    // Late rejection when allowLate is false.
    const lateCourseRes = await request(
      "/api/v1/courses",
      admin.cookie,
      json("POST", {
        code: "ASSIGN-LATE",
        title: "Late Gate",
        enrollmentMode: "invite_only",
      })
    )
    const lateCourse = (await lateCourseRes.json()) as { id: string }
    const lateMod = (await (
      await request(
        `/api/v1/courses/${lateCourse.id}/modules`,
        admin.cookie,
        json("POST", { title: "M" })
      )
    ).json()) as { id: string }
    await request(
      `/api/v1/modules/${lateMod.id}/lessons`,
      admin.cookie,
      json("POST", { title: "L", content: "x", isMandatory: true })
    )
    const pastDeadline = new Date(Date.now() - 60_000)
    const lateAssignmentRes = await request(
      `/api/v1/courses/${lateCourse.id}/assignments`,
      admin.cookie,
      json("POST", {
        title: "Past due",
        instructions: "Too late",
        deadlineAt: pastDeadline.toISOString(),
        maxMarks: 5,
        allowLate: false,
        requiredForCompletion: false,
      })
    )
    const lateAssignment = (await lateAssignmentRes.json()) as { id: string }
    await request(`/api/v1/courses/${lateCourse.id}/publish`, admin.cookie, {
      method: "POST",
    })
    await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", {
        courseId: lateCourse.id,
        employeeId: learner.userId,
      })
    )
    const lateSubmit = await request(
      `/api/v1/learning/assignments/${lateAssignment.id}/submission`,
      learner.cookie,
      json("PUT", { textAnswer: "Late text" })
    )
    assert.equal(lateSubmit.status, 400)
  } finally {
    await app.close()
  }
})
