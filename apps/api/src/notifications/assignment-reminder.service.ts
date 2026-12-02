import { assignment, assignmentSubmission, db, enrollment } from "@et/db"
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common"
import { and, eq, gt } from "drizzle-orm"
import { NotificationDispatcher } from "./notification-dispatcher.service.js"
import { OrganizationSettingsService } from "./organization-settings.service.js"

const HOUR_MS = 60 * 60 * 1000

/**
 * Hourly poller for assignment deadline reminders (OD-5). Uses an in-process
 * interval instead of `@nestjs/schedule` (Nest 12 Reflector conflict). Idempotent
 * per (assignmentId, enrollmentId, deadlineAt) via NotificationDispatcher.
 */
@Injectable()
export class AssignmentReminderService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AssignmentReminderService.name)
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    @Inject(NotificationDispatcher)
    private readonly dispatcher: NotificationDispatcher,
    @Inject(OrganizationSettingsService)
    private readonly settings: OrganizationSettingsService
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.handleTick()
    }, HOUR_MS)
    // Unref so the timer does not keep hermetic tests alive after app.close().
    this.timer.unref?.()
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  private async handleTick() {
    try {
      const result = await this.runDeadlineReminders(new Date())
      if (result.sent > 0) {
        this.logger.log(`Sent ${result.sent} assignment deadline reminder(s)`)
      }
    } catch (error) {
      this.logger.error(
        `Assignment reminder job failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  /**
   * Finds active enrollments whose assignment deadline falls inside the lead
   * window and that are not yet graded, then dispatches idempotent reminders.
   * Exposed for tests / dry-run.
   */
  async runDeadlineReminders(now = new Date()) {
    const orgHours = await this.settings.reminderHoursDefault()

    const rows = await db
      .select({
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        deadlineAt: assignment.deadlineAt,
        reminderHoursBefore: assignment.reminderHoursBefore,
        courseId: assignment.courseId,
        enrollmentId: enrollment.id,
        employeeId: enrollment.employeeId,
        submissionStatus: assignmentSubmission.status,
      })
      .from(assignment)
      .innerJoin(
        enrollment,
        and(
          eq(enrollment.courseId, assignment.courseId),
          eq(enrollment.status, "active")
        )
      )
      .leftJoin(
        assignmentSubmission,
        and(
          eq(assignmentSubmission.assignmentId, assignment.id),
          eq(assignmentSubmission.enrollmentId, enrollment.id)
        )
      )
      .where(gt(assignment.deadlineAt, now))

    let sent = 0
    let scanned = 0
    for (const row of rows) {
      if (row.submissionStatus === "graded") continue

      const hours = row.reminderHoursBefore ?? orgHours
      const windowMs = hours * 60 * 60 * 1000
      const opensAt = row.deadlineAt.getTime() - windowMs
      if (now.getTime() < opensAt) continue

      scanned += 1
      const created = await this.dispatcher.notifyAssignmentDeadlineReminder({
        employeeId: row.employeeId,
        assignmentId: row.assignmentId,
        enrollmentId: row.enrollmentId,
        courseId: row.courseId,
        assignmentTitle: row.assignmentTitle,
        deadlineAt: row.deadlineAt,
      })
      if (created) sent += 1
    }

    return { scanned, sent }
  }
}
