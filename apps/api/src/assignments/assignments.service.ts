import { AuthzService, an } from "@et/authz"
import {
  ASSIGNMENT_DEFAULT_ACCEPT_MIME,
  MEDIA_MAX_BYTES,
  type AssignmentInput,
  type AssignmentSubmissionInput,
  type AssignmentSubmissionUploadUrlInput,
  type AssignmentUpdateInput,
  type GradeAssignmentSubmissionInput,
} from "@et/contracts"
import {
  assignment,
  assignmentSubmission,
  course,
  type DatabaseTransaction,
  db,
  enrollment,
  organizationStorage,
  courseResource,
  lessonVideo,
  storagePendingUpload,
} from "@et/db"
import { HttpStatus, Inject, Injectable, forwardRef } from "@nestjs/common"
import { and, asc, eq, ne, type SQL, sql } from "drizzle-orm"
import { type AuditRecorder, InjectAudit } from "../common/audit.port.js"
import { env } from "../env.js"
import { EnrollmentsService } from "../enrollments/enrollments.service.js"
import { apiError } from "../http/api-error.js"
import { STORAGE, type StoragePort } from "../media/storage.js"

const DEFAULT_ORG_ID = "default"

@Injectable()
export class AssignmentsService {
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(forwardRef(() => EnrollmentsService))
    private readonly enrollments: EnrollmentsService,
    @Inject(STORAGE) private readonly storage: StoragePort,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  async listForCourse(courseId: string, conditions: SQL) {
    await this.assertCourseReadable(courseId, conditions)
    const rows = await db.query.assignment.findMany({
      where: eq(assignment.courseId, courseId),
      orderBy: [asc(assignment.deadlineAt)],
    })
    return rows.map((row) => this.serializeAssignment(row))
  }

  async findOneInstructor(id: string, conditions: SQL) {
    const row = await this.loadAssignment(id)
    await this.assertCourseReadable(row.courseId, conditions)
    return this.serializeAssignment(row)
  }

  async create(actorId: string, courseId: string, input: AssignmentInput) {
    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, courseId),
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    await this.authz.assert(actorId, "update", an("Course", courseRow))
    this.validateMimeList(input.acceptMimeTypes ?? null)

    const id = crypto.randomUUID()
    return await db.transaction(async (tx) => {
      await tx.insert(assignment).values({
        id,
        courseId,
        title: input.title,
        instructions: input.instructions,
        deadlineAt: input.deadlineAt,
        maxMarks: input.maxMarks,
        allowLate: input.allowLate,
        acceptMimeTypes: input.acceptMimeTypes ?? null,
        maxFileBytes: input.maxFileBytes ?? null,
        requiredForCompletion: input.requiredForCompletion,
        reminderHoursBefore: input.reminderHoursBefore ?? null,
        createdBy: actorId,
      })
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSIGNMENT_CREATED",
          resourceType: "assignment",
          resourceId: id,
          newValues: {
            courseId,
            title: input.title,
            requiredForCompletion: input.requiredForCompletion,
            deadlineAt: input.deadlineAt,
          },
        },
        tx
      )
      const created = await this.loadAssignment(id, tx)
      return this.serializeAssignment(created)
    })
  }

  async update(
    actorId: string,
    id: string,
    input: AssignmentUpdateInput,
    conditions: SQL
  ) {
    const existing = await this.loadAssignment(id)
    await this.assertCourseReadable(existing.courseId, conditions)
    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, existing.courseId),
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    await this.authz.assert(actorId, "update", an("Course", courseRow))
    if (input.acceptMimeTypes !== undefined) {
      this.validateMimeList(input.acceptMimeTypes)
    }

    return await db.transaction(async (tx) => {
      await tx
        .update(assignment)
        .set({
          ...(input.title != null ? { title: input.title } : {}),
          ...(input.instructions != null
            ? { instructions: input.instructions }
            : {}),
          ...(input.deadlineAt != null ? { deadlineAt: input.deadlineAt } : {}),
          ...(input.maxMarks != null ? { maxMarks: input.maxMarks } : {}),
          ...(input.allowLate != null ? { allowLate: input.allowLate } : {}),
          ...(input.acceptMimeTypes !== undefined
            ? { acceptMimeTypes: input.acceptMimeTypes }
            : {}),
          ...(input.maxFileBytes !== undefined
            ? { maxFileBytes: input.maxFileBytes }
            : {}),
          ...(input.requiredForCompletion != null
            ? { requiredForCompletion: input.requiredForCompletion }
            : {}),
          ...(input.reminderHoursBefore !== undefined
            ? { reminderHoursBefore: input.reminderHoursBefore }
            : {}),
        })
        .where(eq(assignment.id, id))
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSIGNMENT_UPDATED",
          resourceType: "assignment",
          resourceId: id,
          newValues: input,
        },
        tx
      )
      const updated = await this.loadAssignment(id, tx)
      return this.serializeAssignment(updated)
    })
  }

  async listSubmissions(assignmentId: string, conditions: SQL) {
    const row = await this.loadAssignment(assignmentId)
    await this.assertCourseReadable(row.courseId, conditions)
    const submissions = await db.query.assignmentSubmission.findMany({
      where: eq(assignmentSubmission.assignmentId, assignmentId),
      orderBy: [asc(assignmentSubmission.submittedAt)],
      with: {
        enrollment: {
          with: {
            employee: {
              with: {
                user: { columns: { name: true } },
              },
            },
          },
        },
      },
    })
    return submissions.map((item) => ({
      ...this.serializeSubmission(item),
      employeeId: item.enrollment.employeeId,
      employeeName: item.enrollment.employee?.user?.name ?? null,
      employeeNumber: item.enrollment.employee?.employeeNumber ?? null,
    }))
  }

  async learnerView(actorId: string, id: string, conditions: SQL) {
    const row = await this.loadAssignment(id)
    const enrollmentRow = await this.requireEnrollment(
      actorId,
      row.courseId,
      conditions
    )
    const submission = await db.query.assignmentSubmission.findFirst({
      where: and(
        eq(assignmentSubmission.assignmentId, id),
        eq(assignmentSubmission.enrollmentId, enrollmentRow.id)
      ),
    })
    return {
      ...this.serializeAssignment(row),
      enrollmentId: enrollmentRow.id,
      submission: submission ? this.serializeSubmission(submission) : null,
    }
  }

  async uploadUrl(
    actorId: string,
    assignmentId: string,
    input: AssignmentSubmissionUploadUrlInput,
    conditions: SQL
  ) {
    const row = await this.loadAssignment(assignmentId)
    const enrollmentRow = await this.requireActiveEnrollment(
      actorId,
      row.courseId,
      conditions
    )
    await this.authz.assert(
      actorId,
      "update",
      an("Enrollment", enrollmentRow)
    )
    this.assertCanSubmit(row)
    this.validateUpload(row, {
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    })
    await this.assertQuota(input.sizeBytes)

    // Bind the key to the actor so a leaked peer key cannot be attached.
    const objectKey = `assignments/${assignmentId}/${actorId}/${crypto.randomUUID()}`
    await db
      .insert(storagePendingUpload)
      .values({
        objectKey,
        sizeBytes: input.sizeBytes,
        actorId,
      })
      .onConflictDoUpdate({
        target: storagePendingUpload.objectKey,
        set: { sizeBytes: input.sizeBytes, actorId },
      })
    const uploadUrl = await this.storage.presignPut(objectKey, {
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    })
    return {
      uploadUrl,
      objectKey,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    }
  }

  async upsertSubmission(
    actorId: string,
    assignmentId: string,
    input: AssignmentSubmissionInput,
    conditions: SQL
  ) {
    const row = await this.loadAssignment(assignmentId)
    const enrollmentRow = await this.requireActiveEnrollment(
      actorId,
      row.courseId,
      conditions
    )
    await this.authz.assert(
      actorId,
      "update",
      an("Enrollment", enrollmentRow)
    )
    this.assertCanSubmit(row)

    let mimeType: string | null = null
    let sizeBytes: number | null = null
    if (input.objectKey != null) {
      const ownedPrefix = `assignments/${assignmentId}/${actorId}/`
      const keyPattern = new RegExp(
        `^assignments/${assignmentId}/${actorId}/[0-9a-f-]{36}$`,
        "i"
      )
      if (
        !input.objectKey.startsWith(ownedPrefix) ||
        input.objectKey.includes("..") ||
        !keyPattern.test(input.objectKey)
      ) {
        apiError(HttpStatus.BAD_REQUEST, "Invalid upload object key.")
      }
      const info = await this.storage.headObject(input.objectKey)
      if (!info) {
        apiError(HttpStatus.BAD_REQUEST, "The uploaded file could not be found.")
      }
      mimeType = info.contentType ?? ""
      sizeBytes = info.sizeBytes ?? 0
      this.validateUpload(row, {
        contentType: mimeType,
        sizeBytes,
      })
    }

    let orphanedObjectKey: string | null = null
    const result = await db.transaction(async (tx) => {
      const [lockedEnrollment] = await tx
        .select()
        .from(enrollment)
        .where(eq(enrollment.id, enrollmentRow.id))
        .for("update")
      if (!lockedEnrollment || lockedEnrollment.status !== "active") {
        apiError(
          HttpStatus.BAD_REQUEST,
          "Submissions are only available on an active enrollment."
        )
      }

      // Lock the unique (assignment, enrollment) row so grade cannot race an update.
      const [existing] = await tx
        .select()
        .from(assignmentSubmission)
        .where(
          and(
            eq(assignmentSubmission.assignmentId, assignmentId),
            eq(assignmentSubmission.enrollmentId, enrollmentRow.id)
          )
        )
        .for("update")
      if (existing?.status === "graded") {
        apiError(
          HttpStatus.BAD_REQUEST,
          "This submission has been graded and can no longer be updated."
        )
      }

      if (input.objectKey != null) {
        const claimed = await tx.query.assignmentSubmission.findFirst({
          columns: { id: true },
          where: and(
            eq(assignmentSubmission.objectKey, input.objectKey),
            existing ? ne(assignmentSubmission.id, existing.id) : undefined
          ),
        })
        if (claimed) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "This upload is already attached to another submission."
          )
        }
      }

      const previousBytes = existing?.sizeBytes ?? 0
      const nextBytes = sizeBytes ?? 0
      const [pendingForKey] =
        input.objectKey == null
          ? []
          : await tx
              .select({ sizeBytes: storagePendingUpload.sizeBytes })
              .from(storagePendingUpload)
              .where(
                and(
                  eq(storagePendingUpload.objectKey, input.objectKey),
                  eq(storagePendingUpload.actorId, actorId)
                )
              )
              .limit(1)
      // Pending reservation already counted in usage; only charge the remainder.
      const delta = nextBytes - previousBytes - (pendingForKey?.sizeBytes ?? 0)
      if (delta > 0) {
        await this.assertQuota(delta)
      }

      const submittedAt = new Date()
      if (existing) {
        const previousKey = existing.objectKey
        await tx
          .update(assignmentSubmission)
          .set({
            status: "submitted",
            textAnswer: input.textAnswer ?? null,
            objectKey: input.objectKey ?? null,
            mimeType,
            sizeBytes,
            submittedAt,
            gradeMarks: null,
            feedback: null,
            gradedAt: null,
            gradedBy: null,
          })
          .where(eq(assignmentSubmission.id, existing.id))
        if (input.objectKey != null) {
          await tx
            .delete(storagePendingUpload)
            .where(
              and(
                eq(storagePendingUpload.objectKey, input.objectKey),
                eq(storagePendingUpload.actorId, actorId)
              )
            )
        }
        await this.audit?.record(
          {
            actorId,
            actorType: "USER",
            action: "ASSIGNMENT_SUBMISSION_UPDATED",
            resourceType: "assignment_submission",
            resourceId: existing.id,
            newValues: {
              assignmentId,
              enrollmentId: enrollmentRow.id,
              hasFile: input.objectKey != null,
            },
          },
          tx
        )
        if (previousKey && previousKey !== input.objectKey) {
          orphanedObjectKey = previousKey
        }
        const updated = await this.loadSubmission(existing.id, tx)
        return this.serializeSubmission(updated)
      }

      const id = crypto.randomUUID()
      await tx.insert(assignmentSubmission).values({
        id,
        assignmentId,
        enrollmentId: enrollmentRow.id,
        status: "submitted",
        textAnswer: input.textAnswer ?? null,
        objectKey: input.objectKey ?? null,
        mimeType,
        sizeBytes,
        submittedAt,
      })
      if (input.objectKey != null) {
        await tx
          .delete(storagePendingUpload)
          .where(
            and(
              eq(storagePendingUpload.objectKey, input.objectKey),
              eq(storagePendingUpload.actorId, actorId)
            )
          )
      }
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSIGNMENT_SUBMISSION_CREATED",
          resourceType: "assignment_submission",
          resourceId: id,
          newValues: {
            assignmentId,
            enrollmentId: enrollmentRow.id,
            hasFile: input.objectKey != null,
          },
        },
        tx
      )
      const created = await this.loadSubmission(id, tx)
      return this.serializeSubmission(created)
    })
    if (orphanedObjectKey) {
      await this.storage.deleteObject(orphanedObjectKey).catch(() => undefined)
    }
    return result
  }

  /** Signed download for the learner's own attached file. */
  async learnerSubmissionFileUrl(
    actorId: string,
    assignmentId: string,
    conditions: SQL
  ) {
    const row = await this.loadAssignment(assignmentId)
    const enrollmentRow = await this.requireEnrollment(
      actorId,
      row.courseId,
      conditions
    )
    const submission = await db.query.assignmentSubmission.findFirst({
      where: and(
        eq(assignmentSubmission.assignmentId, assignmentId),
        eq(assignmentSubmission.enrollmentId, enrollmentRow.id)
      ),
    })
    if (!submission?.objectKey) {
      apiError(HttpStatus.NOT_FOUND, "No file is attached to this submission.")
    }
    const url = await this.storage.presignGet(submission.objectKey, {
      disposition: "attachment",
      filename: submission.objectKey.split("/").pop(),
    })
    return { url, mimeType: submission.mimeType }
  }

  /** Signed download for instructors grading a submission. */
  async instructorSubmissionFileUrl(
    actorId: string,
    assignmentId: string,
    submissionId: string,
    conditions: SQL
  ) {
    const row = await this.loadAssignment(assignmentId)
    await this.assertCourseReadable(row.courseId, conditions)
    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, row.courseId),
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    await this.authz.assert(actorId, "update", an("Course", courseRow))

    const submission = await this.loadSubmission(submissionId)
    if (submission.assignmentId !== assignmentId) {
      apiError(HttpStatus.NOT_FOUND, "Submission not found")
    }
    if (!submission.objectKey) {
      apiError(HttpStatus.NOT_FOUND, "No file is attached to this submission.")
    }
    const url = await this.storage.presignGet(submission.objectKey, {
      disposition: "attachment",
      filename: submission.objectKey.split("/").pop(),
    })
    return { url, mimeType: submission.mimeType }
  }

  async gradeSubmission(
    actorId: string,
    assignmentId: string,
    submissionId: string,
    input: GradeAssignmentSubmissionInput,
    conditions: SQL
  ) {
    const row = await this.loadAssignment(assignmentId)
    await this.assertCourseReadable(row.courseId, conditions)
    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, row.courseId),
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    await this.authz.assert(actorId, "update", an("Course", courseRow))

    const submission = await this.loadSubmission(submissionId)
    if (submission.assignmentId !== assignmentId) {
      apiError(HttpStatus.NOT_FOUND, "Submission not found")
    }
    if (submission.status !== "submitted" && submission.status !== "graded") {
      apiError(HttpStatus.BAD_REQUEST, "Only submitted work can be graded.")
    }
    if (input.gradeMarks > row.maxMarks) {
      apiError(
        HttpStatus.BAD_REQUEST,
        `Grade cannot exceed the assignment maximum of ${row.maxMarks}.`
      )
    }

    let issuedCertificateId: string | null = null
    const gradedRow = await db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(assignmentSubmission)
        .where(eq(assignmentSubmission.id, submissionId))
        .for("update")
      if (!locked || locked.assignmentId !== assignmentId) {
        apiError(HttpStatus.NOT_FOUND, "Submission not found")
      }
      if (locked.status !== "submitted" && locked.status !== "graded") {
        apiError(HttpStatus.BAD_REQUEST, "Only submitted work can be graded.")
      }

      const gradedAt = new Date()
      await tx
        .update(assignmentSubmission)
        .set({
          status: "graded",
          gradeMarks: input.gradeMarks,
          feedback: input.feedback ?? null,
          gradedAt,
          gradedBy: actorId,
        })
        .where(eq(assignmentSubmission.id, submissionId))
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSIGNMENT_SUBMISSION_GRADED",
          resourceType: "assignment_submission",
          resourceId: submissionId,
          newValues: {
            assignmentId,
            gradeMarks: input.gradeMarks,
            enrollmentId: locked.enrollmentId,
          },
        },
        tx
      )
      const completion = await this.enrollments.evaluateCompletion(
        tx,
        actorId,
        locked.enrollmentId
      )
      issuedCertificateId = completion.issuedCertificateId
      const graded = await this.loadSubmission(submissionId, tx)
      return this.serializeSubmission(graded)
    })
    await this.enrollments.renderIssuedCertificatePdf(issuedCertificateId)
    return gradedRow
  }

  private serializeAssignment(row: typeof assignment.$inferSelect) {
    return {
      id: row.id,
      courseId: row.courseId,
      title: row.title,
      instructions: row.instructions,
      deadlineAt: row.deadlineAt,
      maxMarks: row.maxMarks,
      allowLate: row.allowLate,
      acceptMimeTypes: row.acceptMimeTypes,
      maxFileBytes: row.maxFileBytes,
      requiredForCompletion: row.requiredForCompletion,
      reminderHoursBefore: row.reminderHoursBefore,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }

  private serializeSubmission(row: typeof assignmentSubmission.$inferSelect) {
    return {
      id: row.id,
      assignmentId: row.assignmentId,
      enrollmentId: row.enrollmentId,
      status: row.status,
      textAnswer: row.textAnswer,
      objectKey: row.objectKey,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      submittedAt: row.submittedAt,
      gradeMarks: row.gradeMarks,
      feedback: row.feedback,
      gradedAt: row.gradedAt,
      gradedBy: row.gradedBy,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }

  private async loadAssignment(
    id: string,
    tx: DatabaseTransaction | typeof db = db
  ) {
    const row = await tx.query.assignment.findFirst({
      where: eq(assignment.id, id),
    })
    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Assignment not found")
    }
    return row
  }

  private async loadSubmission(
    id: string,
    tx: DatabaseTransaction | typeof db = db
  ) {
    const row = await tx.query.assignmentSubmission.findFirst({
      where: eq(assignmentSubmission.id, id),
    })
    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Submission not found")
    }
    return row
  }

  private async assertCourseReadable(courseId: string, conditions: SQL) {
    const courseRow = await db.query.course.findFirst({
      where: and(conditions, eq(course.id, courseId)),
      columns: { id: true },
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
  }

  /**
   * Learner paths bind the actor's own enrollment. Managers hold coarse
   * Enrollment update for approve/reject; without employeeId they would match
   * any enrollment on the course via `@Conditions() → true`.
   */
  private async requireEnrollment(
    actorId: string,
    courseId: string,
    conditions: SQL
  ) {
    // Prefer active when a prior completed enrollment also exists.
    const enrollmentRow =
      (await db.query.enrollment.findFirst({
        where: and(
          conditions,
          eq(enrollment.employeeId, actorId),
          eq(enrollment.courseId, courseId),
          eq(enrollment.status, "active")
        ),
      })) ??
      (await db.query.enrollment.findFirst({
        where: and(
          conditions,
          eq(enrollment.employeeId, actorId),
          eq(enrollment.courseId, courseId),
          eq(enrollment.status, "completed")
        ),
      }))
    if (!enrollmentRow) {
      apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
    }
    return enrollmentRow
  }

  private async requireActiveEnrollment(
    actorId: string,
    courseId: string,
    conditions: SQL
  ) {
    const enrollmentRow = await db.query.enrollment.findFirst({
      where: and(
        conditions,
        eq(enrollment.employeeId, actorId),
        eq(enrollment.courseId, courseId),
        eq(enrollment.status, "active")
      ),
    })
    if (!enrollmentRow) {
      apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
    }
    return enrollmentRow
  }

  private assertCanSubmit(row: typeof assignment.$inferSelect) {
    const now = Date.now()
    if (now > row.deadlineAt.getTime() && !row.allowLate) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "The deadline has passed; late submissions are not allowed."
      )
    }
  }

  private allowedMimeTypes(row: typeof assignment.$inferSelect): string[] {
    return row.acceptMimeTypes?.length
      ? row.acceptMimeTypes
      : [...ASSIGNMENT_DEFAULT_ACCEPT_MIME]
  }

  private maxBytes(row: typeof assignment.$inferSelect): number {
    return row.maxFileBytes ?? MEDIA_MAX_BYTES
  }

  private validateMimeList(types: string[] | null) {
    if (!types) return
    for (const type of types) {
      if (!ASSIGNMENT_DEFAULT_ACCEPT_MIME.includes(type)) {
        apiError(
          HttpStatus.BAD_REQUEST,
          `Accepted type "${type}" is outside the organization media allowlist.`
        )
      }
    }
  }

  private validateUpload(
    row: typeof assignment.$inferSelect,
    input: { contentType: string; sizeBytes: number }
  ) {
    const normalized = input.contentType.trim().toLowerCase()
    if (!this.allowedMimeTypes(row).includes(normalized)) {
      apiError(HttpStatus.BAD_REQUEST, "This file type is not allowed.")
    }
    if (input.sizeBytes > this.maxBytes(row)) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This file exceeds the maximum allowed size."
      )
    }
  }

  private async usageBytes(): Promise<number> {
    const [row] = await db
      .select({
        value: sql<number>`(
          coalesce((select sum(${courseResource.sizeBytes}) from ${courseResource}), 0)
          + coalesce((select sum(${lessonVideo.sizeBytes}) from ${lessonVideo}), 0)
          + coalesce((select sum(${assignmentSubmission.sizeBytes}) from ${assignmentSubmission}), 0)
          + coalesce((select sum(${storagePendingUpload.sizeBytes}) from ${storagePendingUpload}), 0)
        )`,
      })
      .from(sql`(select 1) as one`)
    return Number(row?.value ?? 0)
  }

  private async assertQuota(additionalBytes: number) {
    const [usage, org] = await Promise.all([
      this.usageBytes(),
      db.query.organizationStorage.findFirst({
        columns: { quotaBytes: true },
        where: eq(organizationStorage.id, DEFAULT_ORG_ID),
      }),
    ])
    const quota = org?.quotaBytes ?? env.STORAGE_QUOTA_BYTES
    if (usage + additionalBytes > quota) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This upload would exceed the organization's storage quota."
      )
    }
  }
}
