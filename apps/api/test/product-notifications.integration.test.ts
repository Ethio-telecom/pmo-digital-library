import assert from "node:assert/strict"
import { test } from "node:test"
import { NOTIFICATION_TYPES } from "@et/contracts"
import { db, notification, notificationDelivery } from "@et/db"
import { and, eq } from "drizzle-orm"
import { AppModule } from "../src/app.module.js"
import {
  assignRoleByKey,
  ROLE_ADMIN,
  ROLE_LEARNER,
  ROLE_MANAGER,
  seedRolesAndPermissions,
} from "../src/authz/permissions.js"
import { MAIL, type MemoryMail } from "../src/mail/mail.js"
import { AssignmentReminderService } from "../src/notifications/assignment-reminder.service.js"
import { NotificationDispatcher } from "../src/notifications/notification-dispatcher.service.js"
import { startApp } from "./start-app.js"

test("product notifications: enrollment, results, reminder, completion + soft-fail email", {
  skip: process.env.PERMISSION_INTEGRATION_TEST !== "1",
}, async () => {
  const { app, base } = await startApp(AppModule)
  const mail = app.get(MAIL) as MemoryMail
  const dispatcher = app.get(NotificationDispatcher)
  const reminders = app.get(AssignmentReminderService)

  try {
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

    await seedRolesAndPermissions()
    const admin = await signUp(
      `admin-s6-${crypto.randomUUID()}@example.invalid`
    )
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const manager = await signUp(
      `manager-s6-${crypto.randomUUID()}@example.invalid`
    )
    await assignRoleByKey(manager.userId, ROLE_MANAGER)
    const learner = await signUp(
      `learner-s6-${crypto.randomUUID()}@example.invalid`
    )
    await assignRoleByKey(learner.userId, ROLE_LEARNER)

    const dept = await request(
      "/api/v1/departments",
      admin.cookie,
      json("POST", { name: `Dept-S6-${crypto.randomUUID().slice(0, 8)}` })
    )
    assert.equal(dept.status, 201, await dept.clone().text())
    const departmentId = ((await dept.json()) as { id: string }).id

    const sectionRes = await request(
      "/api/v1/sections",
      admin.cookie,
      json("POST", {
        departmentId,
        name: `Sec-S6-${crypto.randomUUID().slice(0, 8)}`,
      })
    )
    assert.equal(sectionRes.status, 201, await sectionRes.clone().text())
    const sectionId = ((await sectionRes.json()) as { id: string }).id

    const managerEmp = await request(
      "/api/v1/employees",
      admin.cookie,
      json("POST", {
        employeeNumber: `M-${crypto.randomUUID().slice(0, 6)}`,
        userId: manager.userId,
      })
    )
    assert.equal(managerEmp.status, 201, await managerEmp.clone().text())

    const learnerEmp = await request(
      "/api/v1/employees",
      admin.cookie,
      json("POST", {
        employeeNumber: `L-${crypto.randomUUID().slice(0, 6)}`,
        userId: learner.userId,
        sectionId,
      })
    )
    assert.equal(learnerEmp.status, 201, await learnerEmp.clone().text())

    const deptManager = await request(
      `/api/v1/departments/${departmentId}`,
      admin.cookie,
      json("PATCH", { managerId: manager.userId })
    )
    assert.equal(deptManager.status, 200, await deptManager.clone().text())

    const courseCreated = await request(
      "/api/v1/courses",
      admin.cookie,
      json("POST", {
        code: `S6-${crypto.randomUUID().slice(0, 6)}`,
        title: "S6 Notified Course",
        enrollmentMode: "approval",
        capacity: null,
      })
    )
    assert.equal(courseCreated.status, 201, await courseCreated.clone().text())
    const courseId = ((await courseCreated.json()) as { id: string }).id

    const modRes = await request(
      `/api/v1/courses/${courseId}/modules`,
      admin.cookie,
      json("POST", { title: "Module 1" })
    )
    assert.equal(modRes.status, 201, await modRes.clone().text())
    const moduleId = ((await modRes.json()) as { id: string }).id
    const lessonRes = await request(
      `/api/v1/modules/${moduleId}/lessons`,
      admin.cookie,
      json("POST", {
        title: "Lesson 1",
        isMandatory: true,
        requireSequential: true,
      })
    )
    assert.equal(lessonRes.status, 201, await lessonRes.clone().text())
    const lessonId = ((await lessonRes.json()) as { id: string }).id

    const assessmentRes = await request(
      `/api/v1/courses/${courseId}/assessments`,
      admin.cookie,
      json("POST", {
        title: "Quiz",
        passingScorePercent: 50,
        maxAttempts: 3,
        requiredForCompletion: false,
        questions: [
          {
            type: "true_false",
            prompt: "Sky is blue?",
            marks: 1,
            correctBoolean: true,
          },
        ],
      })
    )
    assert.equal(assessmentRes.status, 201, await assessmentRes.clone().text())
    const assessment = (await assessmentRes.json()) as {
      id: string
      questions: Array<{ id: string }>
    }

    const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000)
    const assignmentRes = await request(
      `/api/v1/courses/${courseId}/assignments`,
      admin.cookie,
      json("POST", {
        title: "Essay",
        instructions: "Write something",
        deadlineAt: deadline.toISOString(),
        maxMarks: 10,
        allowLate: false,
        requiredForCompletion: false,
        reminderHoursBefore: 24,
      })
    )
    assert.equal(assignmentRes.status, 201, await assignmentRes.clone().text())
    await assignmentRes.json()

    const published = await request(
      `/api/v1/courses/${courseId}/publish`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(published.status, 201, await published.clone().text())

    // Org settings: admin can read/update; learner denied.
    const settingsGet = await request(
      "/api/v1/organization-settings",
      admin.cookie
    )
    assert.equal(settingsGet.status, 200, await settingsGet.clone().text())
    const settingsDenied = await request(
      "/api/v1/organization-settings",
      learner.cookie
    )
    assert.equal(settingsDenied.status, 403)

    const settingsPatch = await request(
      "/api/v1/organization-settings",
      admin.cookie,
      json("PATCH", { assignmentReminderHoursBefore: 48 })
    )
    assert.equal(settingsPatch.status, 200, await settingsPatch.clone().text())
    assert.equal(
      (
        (await settingsPatch.json()) as {
          assignmentReminderHoursBefore: number
        }
      ).assignmentReminderHoursBefore,
      48
    )

    mail.sent.length = 0

    // Request enrollment → manager notified (in-app + email attempt).
    const requested = await request(
      "/api/v1/learning/enrollments",
      learner.cookie,
      json("POST", { courseId })
    )
    assert.equal(requested.status, 201, await requested.clone().text())
    const enrollmentId = ((await requested.json()) as { id: string }).id

    const managerNotes = await db
      .select()
      .from(notification)
      .where(
        and(
          eq(notification.userId, manager.userId),
          eq(notification.type, NOTIFICATION_TYPES.enrollmentRequested)
        )
      )
    assert.equal(managerNotes.length, 1)
    const managerDeliveries = await db
      .select()
      .from(notificationDelivery)
      .where(eq(notificationDelivery.notificationId, managerNotes[0]!.id))
    assert.ok(managerDeliveries.some((row) => row.channel === "in_app"))
    assert.ok(managerDeliveries.some((row) => row.channel === "email"))
    assert.ok(mail.sent.some((message) => message.to.includes("manager-s6")))

    // Approve → learner notified.
    const approved = await request(
      `/api/v1/enrollments/${enrollmentId}/approve`,
      manager.cookie,
      { method: "POST" }
    )
    assert.equal(approved.status, 201, await approved.clone().text())
    const approvedNotes = await db
      .select()
      .from(notification)
      .where(
        and(
          eq(notification.userId, learner.userId),
          eq(notification.type, NOTIFICATION_TYPES.enrollmentApproved)
        )
      )
    assert.equal(approvedNotes.length, 1)

    // Soft-fail email: force mail failure; in-app notification + delivery rows still exist.
    const send = mail.send.bind(mail)
    mail.send = async () => ({ ok: false, error: "forced smtp failure" })
    const soft = await dispatcher.notify({
      userId: learner.userId,
      type: "test.soft_fail",
      title: "Soft fail probe",
      message: "Should still be in-app",
    })
    mail.send = send
    const softDeliveries = await db
      .select()
      .from(notificationDelivery)
      .where(eq(notificationDelivery.notificationId, soft.id))
    assert.ok(
      softDeliveries.some(
        (row) => row.channel === "in_app" && row.status === "sent"
      )
    )
    assert.ok(
      softDeliveries.some(
        (row) =>
          row.channel === "email" &&
          row.status === "failed" &&
          row.lastError === "forced smtp failure"
      )
    )

    // Assessment attempt + release → results notification.
    const attemptRes = await request(
      `/api/v1/learning/assessments/${assessment.id}/attempts`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(attemptRes.status, 201, await attemptRes.clone().text())
    const attemptId = ((await attemptRes.json()) as { id: string }).id
    await request(
      `/api/v1/learning/attempts/${attemptId}/answers`,
      learner.cookie,
      json("PATCH", {
        answers: [
          { questionId: assessment.questions[0]!.id, booleanAnswer: true },
        ],
      })
    )
    const submitted = await request(
      `/api/v1/learning/attempts/${attemptId}/submit`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(submitted.status, 201, await submitted.clone().text())
    const released = await request(
      `/api/v1/assessments/attempts/${attemptId}/release`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(released.status, 201, await released.clone().text())
    const resultsNotes = await db
      .select()
      .from(notification)
      .where(
        and(
          eq(notification.userId, learner.userId),
          eq(notification.type, NOTIFICATION_TYPES.assessmentResultsReleased)
        )
      )
    assert.equal(resultsNotes.length, 1)

    // Deadline reminder (idempotent).
    const firstReminder = await reminders.runDeadlineReminders(new Date())
    assert.ok(firstReminder.sent >= 1)
    const reminderNotes = await db
      .select()
      .from(notification)
      .where(
        and(
          eq(notification.userId, learner.userId),
          eq(notification.type, NOTIFICATION_TYPES.assignmentDeadlineReminder)
        )
      )
    assert.equal(reminderNotes.length, 1)
    const secondReminder = await reminders.runDeadlineReminders(new Date())
    assert.equal(secondReminder.sent, 0)

    // Complete course → completion + certificate notifications.
    const completed = await request(
      `/api/v1/learning/lessons/${lessonId}/complete`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(completed.status, 201, await completed.clone().text())
    const completionNotes = await db
      .select()
      .from(notification)
      .where(
        and(
          eq(notification.userId, learner.userId),
          eq(notification.type, NOTIFICATION_TYPES.courseCompleted)
        )
      )
    assert.equal(completionNotes.length, 1)
    const certNotes = await db
      .select()
      .from(notification)
      .where(
        and(
          eq(notification.userId, learner.userId),
          eq(notification.type, NOTIFICATION_TYPES.certificateIssued)
        )
      )
    assert.equal(certNotes.length, 1)

    // Retry email without duplicating the notification row.
    const beforeCount = (
      await db
        .select()
        .from(notification)
        .where(eq(notification.userId, learner.userId))
    ).length
    const deliveryToRetry = (
      await db
        .select()
        .from(notificationDelivery)
        .where(eq(notificationDelivery.notificationId, certNotes[0]!.id))
    ).find((row) => row.channel === "email")
    assert.ok(deliveryToRetry)
    await db
      .update(notificationDelivery)
      .set({ status: "failed", lastError: "temporary", sentAt: null })
      .where(eq(notificationDelivery.id, deliveryToRetry.id))
    await dispatcher.retryEmailDelivery(deliveryToRetry.id)
    const afterCount = (
      await db
        .select()
        .from(notification)
        .where(eq(notification.userId, learner.userId))
    ).length
    assert.equal(afterCount, beforeCount)
    const retried = (
      await db
        .select()
        .from(notificationDelivery)
        .where(eq(notificationDelivery.id, deliveryToRetry.id))
    )[0]
    assert.equal(retried?.status, "sent")
    assert.ok((retried?.attemptCount ?? 0) >= 2)
  } finally {
    await app.close()
  }
})
