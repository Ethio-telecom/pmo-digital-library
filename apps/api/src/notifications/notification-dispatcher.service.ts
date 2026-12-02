import { NOTIFICATION_TYPES } from "@et/contracts"
import {
  db,
  department,
  employee,
  notification,
  notificationDelivery,
  section,
  user,
} from "@et/db"
import { HttpStatus, Inject, Injectable, Logger } from "@nestjs/common"
import { and, eq, sql } from "drizzle-orm"
import { apiError } from "../http/api-error.js"
import { MAIL, type MailPort } from "../mail/mail.js"
import type { NotificationInput } from "./notification-input.js"
import { NotificationsService } from "./notifications.service.js"

export type DispatchInput = NotificationInput & {
  /** Email subject; defaults to the in-app title. */
  emailSubject?: string
}

/**
 * Writes an in-app notification plus delivery attempt rows, and tries email via
 * MailPort. Email failures are soft: in-app still succeeds (CAP-17).
 */
@Injectable()
export class NotificationDispatcher {
  private readonly logger = new Logger(NotificationDispatcher.name)

  constructor(
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
    @Inject(MAIL)
    private readonly mail: MailPort
  ) {}

  async notify(input: DispatchInput) {
    const created = await this.notifications.notify(input)
    await this.insertDelivery({
      notificationId: created.id,
      channel: "in_app",
      status: "sent",
      attemptCount: 1,
      sentAt: new Date(),
      lastError: null,
    })

    await this.attemptEmail(created.id, input)
    return created
  }

  /**
   * Retries a failed email delivery without creating a new business
   * notification (CAP-17).
   */
  async retryEmailDelivery(deliveryId: string) {
    const [row] = await db
      .select()
      .from(notificationDelivery)
      .where(eq(notificationDelivery.id, deliveryId))
      .limit(1)
    if (!row) apiError(HttpStatus.NOT_FOUND, "Delivery not found")
    if (row.channel !== "email") {
      apiError(HttpStatus.BAD_REQUEST, "Only email deliveries can be retried.")
    }
    if (row.status === "sent") {
      return row
    }

    const [note] = await db
      .select()
      .from(notification)
      .where(eq(notification.id, row.notificationId))
      .limit(1)
    if (!note) apiError(HttpStatus.NOT_FOUND, "Notification not found")

    await this.attemptEmail(
      note.id,
      {
        userId: note.userId,
        type: note.type,
        title: note.title,
        message: note.message,
        actionUrl: note.actionUrl,
        data: note.data,
        emailSubject: note.title,
      },
      row.id
    )

    const [updated] = await db
      .select()
      .from(notificationDelivery)
      .where(eq(notificationDelivery.id, deliveryId))
      .limit(1)
    return updated!
  }

  async notifyEnrollmentRequested(params: {
    enrollmentId: string
    employeeId: string
    courseId: string
    courseTitle: string
    learnerName: string
  }) {
    const managerIds = await managerUserIdsForEmployee(params.employeeId)
    for (const managerId of managerIds) {
      await this.notify({
        userId: managerId,
        type: NOTIFICATION_TYPES.enrollmentRequested,
        title: "Enrollment request pending",
        message: `${params.learnerName} requested enrollment in ${params.courseTitle}.`,
        actionUrl: `/enrollments`,
        data: {
          enrollmentId: params.enrollmentId,
          courseId: params.courseId,
          employeeId: params.employeeId,
        },
      })
    }
  }

  async notifyEnrollmentDecision(params: {
    employeeId: string
    enrollmentId: string
    courseId: string
    courseTitle: string
    approved: boolean
  }) {
    await this.notify({
      userId: params.employeeId,
      type: params.approved
        ? NOTIFICATION_TYPES.enrollmentApproved
        : NOTIFICATION_TYPES.enrollmentRejected,
      title: params.approved ? "Enrollment approved" : "Enrollment rejected",
      message: params.approved
        ? `Your enrollment in ${params.courseTitle} was approved.`
        : `Your enrollment request for ${params.courseTitle} was rejected.`,
      actionUrl: params.approved
        ? `/learning/courses/${params.courseId}`
        : `/learning`,
      data: {
        enrollmentId: params.enrollmentId,
        courseId: params.courseId,
      },
    })
  }

  async notifyAssessmentResultsReleased(params: {
    employeeId: string
    assessmentId: string
    enrollmentId: string
    courseId: string
    assessmentTitle: string
  }) {
    await this.notify({
      userId: params.employeeId,
      type: NOTIFICATION_TYPES.assessmentResultsReleased,
      title: "Assessment results available",
      message: `Results for ${params.assessmentTitle} have been released.`,
      actionUrl: `/learning/courses/${params.courseId}`,
      data: {
        assessmentId: params.assessmentId,
        enrollmentId: params.enrollmentId,
        courseId: params.courseId,
      },
    })
  }

  async notifyCourseCompleted(params: {
    employeeId: string
    enrollmentId: string
    courseId: string
    courseTitle: string
  }) {
    await this.notify({
      userId: params.employeeId,
      type: NOTIFICATION_TYPES.courseCompleted,
      title: "Course completed",
      message: `You completed ${params.courseTitle}.`,
      actionUrl: `/learning/courses/${params.courseId}`,
      data: {
        enrollmentId: params.enrollmentId,
        courseId: params.courseId,
      },
    })
  }

  async notifyCertificateIssued(params: {
    employeeId: string
    certificateId: string
    courseId: string
    courseTitle: string
    certificateNumber: string
  }) {
    await this.notify({
      userId: params.employeeId,
      type: NOTIFICATION_TYPES.certificateIssued,
      title: "Certificate issued",
      message: `Your certificate for ${params.courseTitle} (${params.certificateNumber}) is ready.`,
      actionUrl: `/certificates`,
      data: {
        certificateId: params.certificateId,
        courseId: params.courseId,
        certificateNumber: params.certificateNumber,
      },
    })
  }

  /**
   * Sends an assignment deadline reminder once per
   * (assignmentId, enrollmentId, deadlineAt) key.
   */
  async notifyAssignmentDeadlineReminder(params: {
    employeeId: string
    assignmentId: string
    enrollmentId: string
    courseId: string
    assignmentTitle: string
    deadlineAt: Date
  }) {
    const reminderKey = `${params.assignmentId}:${params.enrollmentId}:${params.deadlineAt.toISOString()}`
    const existing = await db
      .select({ id: notification.id })
      .from(notification)
      .where(
        and(
          eq(notification.userId, params.employeeId),
          eq(notification.type, NOTIFICATION_TYPES.assignmentDeadlineReminder),
          sql`${notification.data}->>'reminderKey' = ${reminderKey}`
        )
      )
      .limit(1)
    if (existing.length > 0) return null

    return await this.notify({
      userId: params.employeeId,
      type: NOTIFICATION_TYPES.assignmentDeadlineReminder,
      title: "Assignment deadline approaching",
      message: `${params.assignmentTitle} is due ${params.deadlineAt.toISOString().slice(0, 10)}.`,
      actionUrl: `/learning/courses/${params.courseId}`,
      data: {
        reminderKey,
        assignmentId: params.assignmentId,
        enrollmentId: params.enrollmentId,
        courseId: params.courseId,
        deadlineAt: params.deadlineAt.toISOString(),
      },
    })
  }

  private async attemptEmail(
    notificationId: string,
    input: DispatchInput,
    existingDeliveryId?: string
  ) {
    const recipient = await db.query.user.findFirst({
      columns: { email: true, name: true },
      where: eq(user.id, input.userId),
    })

    let status: "sent" | "failed" = "failed"
    let lastError: string | null = null
    let sentAt: Date | null = null

    if (!recipient?.email) {
      lastError = "User has no email address"
    } else {
      const result = await this.mail.send({
        to: recipient.email,
        subject: input.emailSubject ?? input.title,
        text: input.message,
        html: `<p>${escapeHtml(input.message)}</p>`,
      })
      if (result.ok) {
        status = "sent"
        sentAt = new Date()
      } else {
        lastError = result.error
        this.logger.warn(
          `Email delivery failed for notification ${notificationId}: ${result.error}`
        )
      }
    }

    if (existingDeliveryId) {
      const [current] = await db
        .select({ attemptCount: notificationDelivery.attemptCount })
        .from(notificationDelivery)
        .where(eq(notificationDelivery.id, existingDeliveryId))
      await db
        .update(notificationDelivery)
        .set({
          status,
          lastError,
          sentAt,
          attemptCount: (current?.attemptCount ?? 0) + 1,
          updatedAt: new Date(),
        })
        .where(eq(notificationDelivery.id, existingDeliveryId))
      return
    }

    await this.insertDelivery({
      notificationId,
      channel: "email",
      status,
      attemptCount: 1,
      sentAt,
      lastError,
    })
  }

  private async insertDelivery(values: {
    notificationId: string
    channel: string
    status: string
    attemptCount: number
    sentAt: Date | null
    lastError: string | null
  }) {
    await db.insert(notificationDelivery).values({
      id: crypto.randomUUID(),
      ...values,
    })
  }
}

/** Section manager and department manager user ids for a learner (deduped). */
export async function managerUserIdsForEmployee(
  employeeId: string
): Promise<string[]> {
  const emp = await db.query.employee.findFirst({
    columns: { sectionId: true },
    where: eq(employee.id, employeeId),
  })
  if (!emp?.sectionId) return []

  const sec = await db.query.section.findFirst({
    columns: { managerId: true, departmentId: true },
    where: eq(section.id, emp.sectionId),
  })
  if (!sec) return []

  const ids = new Set<string>()
  if (sec.managerId) ids.add(sec.managerId)

  const dept = await db.query.department.findFirst({
    columns: { managerId: true },
    where: eq(department.id, sec.departmentId),
  })
  if (dept?.managerId) ids.add(dept.managerId)

  ids.delete(employeeId)
  return [...ids]
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}
