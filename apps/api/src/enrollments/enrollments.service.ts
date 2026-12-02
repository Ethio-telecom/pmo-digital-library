import { AuthzService, an } from "@et/authz"
import {
  ENROLLMENT_STATUS_LABELS,
  type EnrollmentInput,
  type EnrollmentListQuery,
  type LearningEnrollmentInput,
  type PageQuery,
} from "@et/contracts"
import {
  assessment,
  assessmentAttempt,
  assignment,
  assignmentSubmission,
  certificate,
  course,
  courseCompletionRecord,
  courseModule,
  coursePrerequisite,
  type DatabaseTransaction,
  db,
  employee,
  enrollment,
  lesson,
  lessonProgress,
  lessonVideo,
  user,
  videoProgress,
} from "@et/db"
import { HttpStatus, Inject, Injectable, Logger } from "@nestjs/common"
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import { insertCertificate } from "../certificates/certificate-issuance.js"
import { CertificatesService } from "../certificates/certificates.service.js"
import { type AuditRecorder, InjectAudit } from "../common/audit.port.js"
import {
  dateFilter,
  escapeLike,
  type ListFilterRule,
  matchingEnumValues,
  paginate,
  textFilter,
  textMatch,
} from "../common/list-query.js"
import { apiError } from "../http/api-error.js"
import { NotificationDispatcher } from "../notifications/notification-dispatcher.service.js"
import {
  actorManagesEmployee,
  enrollmentOrgScope,
} from "./enrollment-org-scope.js"

const OPEN_ENROLLMENT_STATUSES = ["active", "pending_approval"] as const

const employeeNumberSql = sql`(select ${employee.employeeNumber} from ${employee} where ${employee.id} = ${enrollment.employeeId})`
const courseCodeSql = sql`(select ${course.code} from ${course} where ${course.id} = ${enrollment.courseId})`

const enrollmentSortColumns = {
  employeeNumber: employeeNumberSql,
  courseCode: courseCodeSql,
  status: enrollment.status,
  createdAt: enrollment.createdAt,
} as const

/** Matches through a joined column by re-checking the FK link in an EXISTS. */
function enrollmentFilter(rule: ListFilterRule): SQL {
  switch (rule.field) {
    case "status":
      return inArray(
        enrollment.status,
        matchingEnumValues(ENROLLMENT_STATUS_LABELS, rule) as never[]
      )
    case "createdAt":
      return dateFilter(enrollment.createdAt, rule)
    case "employeeNumber": {
      const { predicate, negate } = textMatch(employee.employeeNumber, rule)
      const match = exists(
        db
          .select({ id: sql`1` })
          .from(employee)
          .where(and(eq(employee.id, enrollment.employeeId), predicate))
      )
      return negate ? sql`not ${match}` : match
    }
    case "employeeName": {
      const { predicate, negate } = textMatch(user.name, rule)
      const match = exists(
        db
          .select({ id: sql`1` })
          .from(employee)
          .innerJoin(user, eq(user.id, employee.id))
          .where(and(eq(employee.id, enrollment.employeeId), predicate))
      )
      return negate ? sql`not ${match}` : match
    }
    case "courseCode": {
      const { predicate, negate } = textMatch(course.code, rule)
      const match = exists(
        db
          .select({ id: sql`1` })
          .from(course)
          .where(and(eq(course.id, enrollment.courseId), predicate))
      )
      return negate ? sql`not ${match}` : match
    }
    case "courseTitle": {
      const { predicate, negate } = textMatch(course.title, rule)
      const match = exists(
        db
          .select({ id: sql`1` })
          .from(course)
          .where(and(eq(course.id, enrollment.courseId), predicate))
      )
      return negate ? sql`not ${match}` : match
    }
    default:
      return textFilter(employeeNumberSql, rule)
  }
}

function serializeEnrollment<
  T extends {
    employee: { employeeNumber: string; user: { name: string } | null } | null
    course: { code: string; title: string } | null
  },
>(row: T) {
  const { employee: emp, course: crs, ...rest } = row
  return {
    ...rest,
    employeeNumber: emp?.employeeNumber ?? "",
    employeeName: emp?.user?.name ?? "",
    courseCode: crs?.code ?? "",
    courseTitle: crs?.title ?? "",
  }
}

type LessonRow = { id: string; isMandatory: boolean }

function summarizeProgress(
  lessons: LessonRow[],
  status: string,
  completedLessonIds: Set<string>
) {
  const totalLessons = lessons.length
  const mandatoryLessons = lessons.filter((item) => item.isMandatory).length
  const completedLessons = lessons.filter((item) =>
    completedLessonIds.has(item.id)
  ).length
  const completedMandatory = lessons.filter(
    (item) => item.isMandatory && completedLessonIds.has(item.id)
  ).length
  const percent =
    totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0
  return {
    totalLessons,
    mandatoryLessons,
    completedLessons,
    completedMandatory,
    percent,
    completed: status === "completed",
  }
}

type EnrollmentRow = typeof enrollment.$inferSelect
type LessonStructureRow = {
  id: string
  moduleId: string
  isMandatory: boolean
  requireSequential: boolean
  position: number
}
type CourseStructure = {
  modules: Array<{ id: string; position: number }>
  lessons: LessonStructureRow[]
}

/** Orders lessons by module position, then lesson position (flat course order). */
function orderLessonsByCourse(
  modules: Array<{ id: string; position: number }>,
  lessons: LessonStructureRow[]
): LessonStructureRow[] {
  const moduleOrder = new Map(modules.map((m) => [m.id, m.position]))
  return [...lessons].sort((a, b) => {
    const modDiff =
      (moduleOrder.get(a.moduleId) ?? 0) - (moduleOrder.get(b.moduleId) ?? 0)
    return modDiff !== 0 ? modDiff : a.position - b.position
  })
}

@Injectable()
export class EnrollmentsService {
  private readonly logger = new Logger(EnrollmentsService.name)

  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CertificatesService)
    private readonly certificates: CertificatesService,
    @Inject(NotificationDispatcher)
    private readonly notifications: NotificationDispatcher,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  renderIssuedCertificatePdf(certificateId: string | null | undefined) {
    return this.certificates.renderIssuedCertificatePdf(certificateId)
  }

  /**
   * After-commit side effects for a newly issued certificate: PDF render plus
   * course-completed and certificate-issued notifications (soft-fail).
   */
  async afterCertificateIssued(certificateId: string | null | undefined) {
    await this.renderIssuedCertificatePdf(certificateId)
    if (!certificateId) return
    try {
      const issued = await db.query.certificate.findFirst({
        where: eq(certificate.id, certificateId),
        with: { course: { columns: { id: true, title: true } } },
      })
      if (!issued) return
      await this.notifications.notifyCourseCompleted({
        employeeId: issued.employeeId,
        enrollmentId: issued.enrollmentId,
        courseId: issued.courseId,
        courseTitle: issued.course?.title ?? "your course",
      })
      await this.notifications.notifyCertificateIssued({
        employeeId: issued.employeeId,
        certificateId: issued.id,
        courseId: issued.courseId,
        courseTitle: issued.course?.title ?? "your course",
        certificateNumber: issued.certificateNumber,
      })
    } catch (error) {
      this.logger.warn(
        `Completion notifications failed for certificate ${certificateId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  async page(actorId: string, query: EnrollmentListQuery, conditions: SQL) {
    const scoped = await enrollmentOrgScope(this.authz, actorId, conditions)
    const filters: SQL[] = [scoped]
    if (query.search) {
      const like = `%${escapeLike(query.search)}%`
      filters.push(
        or(
          exists(
            db
              .select({ id: sql`1` })
              .from(employee)
              .where(
                and(
                  eq(employee.id, enrollment.employeeId),
                  or(
                    ilike(employee.employeeNumber, like),
                    exists(
                      db
                        .select({ id: sql`1` })
                        .from(user)
                        .where(
                          and(eq(user.id, employee.id), ilike(user.name, like))
                        )
                    )
                  )
                )
              )
          ),
          exists(
            db
              .select({ id: sql`1` })
              .from(course)
              .where(
                and(
                  eq(course.id, enrollment.courseId),
                  or(ilike(course.code, like), ilike(course.title, like))
                )
              )
          )
        )!
      )
    }

    filters.push(...query.filter.map(enrollmentFilter))

    const where = and(...filters)
    const order = query.sort.direction === "asc" ? asc : desc

    return await paginate(
      query,
      async (window) =>
        (
          await db.query.enrollment.findMany({
            where,
            with: {
              employee: {
                columns: { employeeNumber: true },
                with: { user: { columns: { name: true } } },
              },
              course: { columns: { code: true, title: true } },
            },
            orderBy: [
              order(enrollmentSortColumns[query.sort.field]),
              order(enrollment.id),
            ],
            ...window,
          })
        ).map(serializeEnrollment),
      () => db.select({ value: count() }).from(enrollment).where(where)
    )
  }

  /** Admin direct enrollment — always creates `active`, regardless of mode. */
  async create(actorId: string, input: EnrollmentInput) {
    const candidate = {
      id: crypto.randomUUID(),
      employeeId: input.employeeId,
      courseId: input.courseId,
      status: "active" as const,
      enrolledAt: new Date(),
      completedAt: null,
      createdBy: actorId,
    }
    await this.authz.assert(actorId, "create", an("Enrollment", candidate), [
      ...Object.keys(input),
    ])

    // Learners may create only their own enrollment via POST /learning/enrollments.
    // Direct enroll requires create for an arbitrary employee (admin / manage).
    const ability = await this.authz.abilityForUser(actorId)
    const canDirectEnroll =
      ability.can("manage", "all") ||
      ability.can(
        "create",
        an("Enrollment", {
          ...candidate,
          employeeId: "__other_employee__",
        })
      )
    if (!canDirectEnroll) {
      apiError(
        HttpStatus.FORBIDDEN,
        "Direct enrollment requires administrator permission. Use the course catalog to enroll yourself."
      )
    }

    return await db.transaction(async (tx) => {
      const courseRow = await this.assertEnrollmentGuards(
        tx,
        input.courseId,
        input.employeeId
      )

      const [row] = await tx
        .insert(enrollment)
        .values({
          id: candidate.id,
          employeeId: candidate.employeeId,
          courseId: candidate.courseId,
          status: candidate.status,
          enrolledAt: candidate.enrolledAt,
          createdBy: candidate.createdBy,
        })
        .returning()

      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to enroll employee")
      }

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ENROLLMENT_CREATED",
          resourceType: "enrollment",
          resourceId: row.id,
          newValues: {
            employeeId: row.employeeId,
            courseId: row.courseId,
            status: row.status,
          },
        },
        tx
      )

      return {
        ...row,
        employeeNumber: "",
        employeeName: "",
        courseCode: courseRow.code,
        courseTitle: courseRow.title,
      }
    })
  }

  /**
   * Learner self-enroll (`open` → active) or request (`approval` → pending).
   * `invite_only` courses reject learner enrollment.
   */
  async selfEnroll(actorId: string, input: LearningEnrollmentInput) {
    const employeeId = actorId
    const employeeRow = await db.query.employee.findFirst({
      columns: { id: true },
      where: eq(employee.id, employeeId),
      with: { user: { columns: { name: true } } },
    })
    if (!employeeRow) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "An employee profile is required to enroll."
      )
    }

    const row = await db.transaction(async (tx) => {
      const courseRow = await this.assertEnrollmentGuards(
        tx,
        input.courseId,
        employeeId
      )

      if (courseRow.enrollmentMode === "invite_only") {
        apiError(
          HttpStatus.BAD_REQUEST,
          "This course is invite-only. Ask an administrator to enroll you."
        )
      }

      const status =
        courseRow.enrollmentMode === "open"
          ? ("active" as const)
          : ("pending_approval" as const)

      const candidate = {
        id: crypto.randomUUID(),
        employeeId,
        courseId: input.courseId,
        status,
        enrolledAt: new Date(),
        createdBy: actorId,
      }
      await this.authz.assert(actorId, "create", an("Enrollment", candidate), [
        "courseId",
        "employeeId",
      ])

      const [row] = await tx
        .insert(enrollment)
        .values({
          id: candidate.id,
          employeeId: candidate.employeeId,
          courseId: candidate.courseId,
          status: candidate.status,
          enrolledAt: candidate.enrolledAt,
          createdBy: candidate.createdBy,
        })
        .returning()

      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to enroll")
      }

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action:
            status === "active"
              ? "ENROLLMENT_SELF_ENROLLED"
              : "ENROLLMENT_REQUESTED",
          resourceType: "enrollment",
          resourceId: row.id,
          newValues: {
            employeeId: row.employeeId,
            courseId: row.courseId,
            status: row.status,
          },
        },
        tx
      )

      return {
        ...row,
        employeeNumber: "",
        employeeName: "",
        courseCode: courseRow.code,
        courseTitle: courseRow.title,
      }
    })

    if (row.status === "pending_approval") {
      try {
        await this.notifications.notifyEnrollmentRequested({
          enrollmentId: row.id,
          employeeId: row.employeeId,
          courseId: row.courseId,
          courseTitle: row.courseTitle,
          learnerName: employeeRow.user?.name ?? "A learner",
        })
      } catch (error) {
        this.logger.warn(
          `Enrollment-request notifications failed for ${row.id}: ${
            error instanceof Error ? error.message : String(error)
          }`
        )
      }
    }

    return row
  }

  async approve(actorId: string, enrollmentId: string) {
    return await this.decideEnrollment(actorId, enrollmentId, "active")
  }

  async reject(actorId: string, enrollmentId: string) {
    return await this.decideEnrollment(actorId, enrollmentId, "rejected")
  }

  private async decideEnrollment(
    actorId: string,
    enrollmentId: string,
    nextStatus: "active" | "rejected"
  ) {
    const decided = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(enrollment)
        .where(eq(enrollment.id, enrollmentId))
        .for("update")

      if (!existing) {
        apiError(HttpStatus.NOT_FOUND, "Enrollment not found")
      }
      if (existing.status !== "pending_approval") {
        apiError(
          HttpStatus.BAD_REQUEST,
          "Only pending enrollment requests can be decided."
        )
      }

      await this.authz.assert(
        actorId,
        "update",
        an("Enrollment", { ...existing, status: nextStatus }),
        ["status", "decidedAt", "decidedBy"]
      )

      if (existing.employeeId === actorId) {
        apiError(
          HttpStatus.FORBIDDEN,
          "You cannot decide your own enrollment request."
        )
      }

      const ability = await this.authz.abilityForUser(actorId)
      const isAdmin =
        ability.can("manage", "all") || ability.can("manage", "Enrollment")
      if (!isAdmin) {
        const manages = await actorManagesEmployee(actorId, existing.employeeId)
        if (!manages) {
          apiError(
            HttpStatus.FORBIDDEN,
            "You can only decide enrollment requests for learners in your department or section."
          )
        }
      }

      // Re-check publish, capacity, and prerequisites on approve (BR-026).
      if (nextStatus === "active") {
        const [courseRow] = await tx
          .select()
          .from(course)
          .where(eq(course.id, existing.courseId))
          .for("update")
        if (courseRow?.status !== "published") {
          apiError(
            HttpStatus.BAD_REQUEST,
            "Only a published course can be enrolled into."
          )
        }
        if (courseRow.capacity != null) {
          const [open] = await tx
            .select({ value: count() })
            .from(enrollment)
            .where(
              and(
                eq(enrollment.courseId, existing.courseId),
                inArray(enrollment.status, [...OPEN_ENROLLMENT_STATUSES]),
                sql`${enrollment.id} <> ${existing.id}`
              )
            )
          if ((open?.value ?? 0) >= courseRow.capacity) {
            apiError(
              HttpStatus.BAD_REQUEST,
              "This course has reached its enrollment capacity."
            )
          }
        }
        await this.assertPrerequisitesMet(
          tx,
          existing.courseId,
          existing.employeeId
        )
      }

      const decidedAt = new Date()
      const [row] = await tx
        .update(enrollment)
        .set({
          status: nextStatus,
          decidedAt,
          decidedBy: actorId,
        })
        .where(eq(enrollment.id, enrollmentId))
        .returning()

      if (!row) {
        apiError(
          HttpStatus.INTERNAL_SERVER_ERROR,
          "Unable to update enrollment"
        )
      }

      const courseRow = await tx.query.course.findFirst({
        columns: { code: true, title: true },
        where: eq(course.id, row.courseId),
      })

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action:
            nextStatus === "active"
              ? "ENROLLMENT_APPROVED"
              : "ENROLLMENT_REJECTED",
          resourceType: "enrollment",
          resourceId: row.id,
          newValues: {
            status: row.status,
            decidedAt: row.decidedAt,
            decidedBy: row.decidedBy,
          },
        },
        tx
      )

      return {
        ...row,
        employeeNumber: "",
        employeeName: "",
        courseCode: courseRow?.code ?? "",
        courseTitle: courseRow?.title ?? "",
      }
    })

    try {
      await this.notifications.notifyEnrollmentDecision({
        employeeId: decided.employeeId,
        enrollmentId: decided.id,
        courseId: decided.courseId,
        courseTitle: decided.courseTitle,
        approved: nextStatus === "active",
      })
    } catch (error) {
      this.logger.warn(
        `Enrollment-decision notification failed for ${decided.id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }

    return decided
  }

  /**
   * Published open/approval courses a learner may join or request, with
   * eligibility flags (prerequisites, capacity, existing open enrollment).
   */
  async catalog(actorId: string, query: PageQuery, conditions: SQL) {
    const employeeRow = await db.query.employee.findFirst({
      columns: { id: true },
      where: eq(employee.id, actorId),
    })

    const filters: SQL[] = [
      conditions,
      eq(course.status, "published"),
      inArray(course.enrollmentMode, ["open", "approval"]),
    ]
    const where = and(...filters)
    const order = desc

    return await paginate(
      query,
      async (window) => {
        const rows = await db.query.course.findMany({
          where,
          columns: {
            id: true,
            code: true,
            title: true,
            description: true,
            status: true,
            enrollmentMode: true,
            capacity: true,
            createdAt: true,
          },
          orderBy: [order(course.createdAt), order(course.id)],
          ...window,
        })

        const courseIds = rows.map((row) => row.id)
        const [ownEnrollments, prereqRows, openCounts] = await Promise.all([
          employeeRow && courseIds.length
            ? db.query.enrollment.findMany({
                where: and(
                  eq(enrollment.employeeId, actorId),
                  inArray(enrollment.courseId, courseIds),
                  inArray(enrollment.status, [
                    ...OPEN_ENROLLMENT_STATUSES,
                    "completed",
                    "rejected",
                  ])
                ),
                columns: {
                  id: true,
                  courseId: true,
                  status: true,
                },
                orderBy: [desc(enrollment.createdAt)],
              })
            : Promise.resolve([]),
          courseIds.length
            ? db.query.coursePrerequisite.findMany({
                where: inArray(coursePrerequisite.courseId, courseIds),
                columns: {
                  courseId: true,
                  prerequisiteCourseId: true,
                },
                with: {
                  prerequisiteCourse: {
                    columns: { id: true, code: true, title: true },
                  },
                },
              })
            : Promise.resolve([]),
          courseIds.length
            ? db
                .select({
                  courseId: enrollment.courseId,
                  value: count(),
                })
                .from(enrollment)
                .where(
                  and(
                    inArray(enrollment.courseId, courseIds),
                    inArray(enrollment.status, [...OPEN_ENROLLMENT_STATUSES])
                  )
                )
                .groupBy(enrollment.courseId)
            : Promise.resolve([]),
        ])

        const enrollmentByCourse = new Map<
          string,
          { id: string; status: string }
        >()
        for (const item of ownEnrollments) {
          if (!enrollmentByCourse.has(item.courseId)) {
            enrollmentByCourse.set(item.courseId, {
              id: item.id,
              status: item.status,
            })
          }
        }

        const prereqsByCourse = new Map<
          string,
          Array<{ id: string; code: string; title: string }>
        >()
        for (const item of prereqRows) {
          const list = prereqsByCourse.get(item.courseId) ?? []
          list.push({
            id: item.prerequisiteCourse.id,
            code: item.prerequisiteCourse.code,
            title: item.prerequisiteCourse.title,
          })
          prereqsByCourse.set(item.courseId, list)
        }

        const openByCourse = new Map(
          openCounts.map((row) => [row.courseId, Number(row.value)] as const)
        )

        const completedPrereqIds = new Set<string>()
        if (employeeRow) {
          const allPrereqIds = [
            ...new Set(prereqRows.map((p) => p.prerequisiteCourseId)),
          ]
          if (allPrereqIds.length > 0) {
            const completed = await db
              .select({ courseId: enrollment.courseId })
              .from(enrollment)
              .where(
                and(
                  eq(enrollment.employeeId, actorId),
                  eq(enrollment.status, "completed"),
                  inArray(enrollment.courseId, allPrereqIds)
                )
              )
            for (const row of completed) completedPrereqIds.add(row.courseId)
          }
        }

        return rows.map((row) => {
          const prerequisites = prereqsByCourse.get(row.id) ?? []
          const unmet = prerequisites.filter(
            (p) => !completedPrereqIds.has(p.id)
          )
          const own = enrollmentByCourse.get(row.id) ?? null
          const openCount = openByCourse.get(row.id) ?? 0
          const atCapacity =
            row.capacity != null ? openCount >= row.capacity : false
          const hasOpen =
            own != null &&
            (own.status === "active" || own.status === "pending_approval")
          const canJoin =
            employeeRow != null &&
            !hasOpen &&
            unmet.length === 0 &&
            !atCapacity &&
            (row.enrollmentMode === "open" || row.enrollmentMode === "approval")

          return {
            ...row,
            prerequisites,
            unmetPrerequisites: unmet,
            prerequisitesMet: unmet.length === 0,
            atCapacity,
            enrollment: own,
            canEnroll: canJoin && row.enrollmentMode === "open",
            canRequest: canJoin && row.enrollmentMode === "approval",
          }
        })
      },
      () => db.select({ value: count() }).from(course).where(where)
    )
  }

  /**
   * Shared guards for admin and learner enrollment writes: published course,
   * known employee, no open duplicate, capacity, prerequisites completed.
   */
  private async assertEnrollmentGuards(
    tx: DatabaseTransaction,
    courseId: string,
    employeeId: string
  ) {
    // Lock the course row so concurrent enroll/approve capacity checks serialize.
    const [courseRow] = await tx
      .select()
      .from(course)
      .where(eq(course.id, courseId))
      .for("update")
    if (!courseRow) {
      apiError(HttpStatus.BAD_REQUEST, "Course not found")
    }
    if (courseRow.status !== "published") {
      apiError(
        HttpStatus.BAD_REQUEST,
        "Only a published course can be enrolled into."
      )
    }

    const employeeRow = await tx.query.employee.findFirst({
      columns: { id: true },
      where: eq(employee.id, employeeId),
    })
    if (!employeeRow) {
      apiError(HttpStatus.BAD_REQUEST, "Employee not found")
    }

    const duplicate = await tx.query.enrollment.findFirst({
      columns: { id: true, status: true },
      where: and(
        eq(enrollment.employeeId, employeeId),
        eq(enrollment.courseId, courseId),
        inArray(enrollment.status, [...OPEN_ENROLLMENT_STATUSES])
      ),
    })
    if (duplicate) {
      apiError(
        HttpStatus.BAD_REQUEST,
        duplicate.status === "pending_approval"
          ? "An enrollment request for this course is already pending."
          : "This employee is already actively enrolled in this course."
      )
    }

    if (courseRow.capacity != null) {
      const [open] = await tx
        .select({ value: count() })
        .from(enrollment)
        .where(
          and(
            eq(enrollment.courseId, courseId),
            inArray(enrollment.status, [...OPEN_ENROLLMENT_STATUSES])
          )
        )
      if ((open?.value ?? 0) >= courseRow.capacity) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "This course has reached its enrollment capacity."
        )
      }
    }

    await this.assertPrerequisitesMet(tx, courseId, employeeId)

    return courseRow
  }

  /**
   * Row-locks the actor's enrollment for a course. Prefers `active` when both
   * an active retake and a prior completed row exist.
   */
  private async lockContentEnrollment(
    tx: DatabaseTransaction,
    actorId: string,
    courseId: string,
    conditions: SQL,
    mode: "active" | "content"
  ): Promise<EnrollmentRow> {
    // Always the actor's own row — managers' coarse Enrollment update must not
    // bind another learner's enrollment on content/write paths.
    const [active] = await tx
      .select()
      .from(enrollment)
      .where(
        and(
          conditions,
          eq(enrollment.employeeId, actorId),
          eq(enrollment.courseId, courseId),
          eq(enrollment.status, "active")
        )
      )
      .for("update")
    if (active) return active

    if (mode === "active") {
      const [completed] = await tx
        .select({ id: enrollment.id, status: enrollment.status })
        .from(enrollment)
        .where(
          and(
            conditions,
            eq(enrollment.employeeId, actorId),
            eq(enrollment.courseId, courseId),
            eq(enrollment.status, "completed")
          )
        )
        .for("update")
      if (completed) {
        apiError(HttpStatus.BAD_REQUEST, "This course is already completed.")
      }
      apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
    }

    const [completed] = await tx
      .select()
      .from(enrollment)
      .where(
        and(
          conditions,
          eq(enrollment.employeeId, actorId),
          eq(enrollment.courseId, courseId),
          eq(enrollment.status, "completed")
        )
      )
      .for("update")
    if (completed) return completed
    apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
  }

  /** Prerequisite courses must already have a completed enrollment (BR-026). */
  private async assertPrerequisitesMet(
    tx: DatabaseTransaction,
    courseId: string,
    employeeId: string
  ) {
    const prereqs = await tx.query.coursePrerequisite.findMany({
      where: eq(coursePrerequisite.courseId, courseId),
      columns: { prerequisiteCourseId: true },
      with: {
        prerequisiteCourse: { columns: { code: true, title: true } },
      },
    })
    if (prereqs.length === 0) return
    const completed = await tx
      .select({ courseId: enrollment.courseId })
      .from(enrollment)
      .where(
        and(
          eq(enrollment.employeeId, employeeId),
          eq(enrollment.status, "completed"),
          inArray(
            enrollment.courseId,
            prereqs.map((p) => p.prerequisiteCourseId)
          )
        )
      )
    const completedIds = new Set(completed.map((row) => row.courseId))
    const unmet = prereqs.filter(
      (p) => !completedIds.has(p.prerequisiteCourseId)
    )
    if (unmet.length > 0) {
      const labels = unmet.map((p) => p.prerequisiteCourse.code).join(", ")
      apiError(
        HttpStatus.BAD_REQUEST,
        `Complete prerequisite course(s) first: ${labels}.`
      )
    }
  }

  /** Learner home: the actor's own enrollments with course and progress. */
  async myCourses(actorId: string, conditions: SQL) {
    const rows = await db.query.enrollment.findMany({
      where: and(conditions, eq(enrollment.employeeId, actorId)),
      with: {
        course: {
          columns: {
            id: true,
            code: true,
            title: true,
            description: true,
            status: true,
          },
          with: {
            modules: {
              columns: { id: true },
              with: {
                lessons: { columns: { id: true, isMandatory: true } },
              },
            },
          },
        },
        progress: { columns: { lessonId: true } },
      },
      orderBy: [desc(enrollment.createdAt)],
    })

    return rows.map((row) => {
      const lessons = row.course.modules.flatMap((mod) => mod.lessons)
      const completedLessonIds = new Set(row.progress.map((p) => p.lessonId))
      const { modules: _modules, ...courseRow } = row.course
      return {
        id: row.id,
        status: row.status,
        enrolledAt: row.enrolledAt,
        completedAt: row.completedAt,
        course: courseRow,
        progress: summarizeProgress(lessons, row.status, completedLessonIds),
      }
    })
  }

  /** Learner course player data, gated on an active or completed enrollment. */
  async learnerCourse(actorId: string, courseId: string, conditions: SQL) {
    // Prefer the current active enrollment when a prior completed row also exists.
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
      const courseExists = await db.query.course.findFirst({
        columns: { id: true },
        where: eq(course.id, courseId),
      })
      if (!courseExists) {
        apiError(HttpStatus.NOT_FOUND, "Course not found")
      }
      const pending = await db.query.enrollment.findFirst({
        columns: { id: true, status: true },
        where: and(
          conditions,
          eq(enrollment.employeeId, actorId),
          eq(enrollment.courseId, courseId),
          eq(enrollment.status, "pending_approval")
        ),
      })
      if (pending) {
        apiError(
          HttpStatus.FORBIDDEN,
          "Your enrollment request is pending approval."
        )
      }
      apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
    }

    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, courseId),
      with: {
        modules: {
          columns: { id: true, title: true, position: true },
          orderBy: (mod, { asc: ascOp }) => [ascOp(mod.position)],
          with: {
            lessons: {
              columns: {
                id: true,
                moduleId: true,
                title: true,
                content: true,
                isMandatory: true,
                requireSequential: true,
                position: true,
              },
              orderBy: (lessonTable, { asc: ascOp }) => [
                ascOp(lessonTable.position),
              ],
            },
          },
        },
      },
    })

    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }

    const lessons = courseRow.modules.flatMap((mod) => mod.lessons)
    const progressRows = await db.query.lessonProgress.findMany({
      columns: { lessonId: true, completedAt: true },
      where: eq(lessonProgress.enrollmentId, enrollmentRow.id),
    })
    const lessonIds = lessons.map((lessonItem) => lessonItem.id)
    const [videoRows, videoProgressRows] = await Promise.all([
      lessonIds.length
        ? db
            .select({ lessonId: lessonVideo.lessonId })
            .from(lessonVideo)
            .where(inArray(lessonVideo.lessonId, lessonIds))
        : Promise.resolve([] as Array<{ lessonId: string }>),
      db.query.videoProgress.findMany({
        columns: { lessonId: true, percent: true },
        where: eq(videoProgress.enrollmentId, enrollmentRow.id),
      }),
    ])
    const hasVideoByLesson = new Set(videoRows.map((row) => row.lessonId))
    const videoPercentByLesson = new Map(
      videoProgressRows.map((row) => [row.lessonId, row.percent] as const)
    )
    const certificateRow = await db.query.certificate.findFirst({
      columns: {
        id: true,
        certificateNumber: true,
        verificationCode: true,
        status: true,
        issuedAt: true,
      },
      where: eq(certificate.enrollmentId, enrollmentRow.id),
    })
    const completedIds = new Set(progressRows.map((p) => p.lessonId))
    const completedAtByLesson = new Map(
      progressRows.map((p) => [p.lessonId, p.completedAt] as const)
    )

    // Lesson completion + sequential lock state, keyed by flat course order.
    const decorate = (item: (typeof lessons)[number]) => {
      const indexInCourse = lessons.findIndex((entry) => entry.id === item.id)
      return {
        ...item,
        completed: completedIds.has(item.id),
        completedAt: completedAtByLesson.get(item.id) ?? null,
        hasVideo: hasVideoByLesson.has(item.id),
        videoPercent: videoPercentByLesson.get(item.id) ?? 0,
        locked:
          item.requireSequential &&
          !lessons
            .slice(0, indexInCourse)
            .every((earlier) => completedIds.has(earlier.id)),
      }
    }

    const assessmentRows = await db.query.assessment.findMany({
      columns: {
        id: true,
        title: true,
        lessonId: true,
        requiredForCompletion: true,
        passingScorePercent: true,
        maxAttempts: true,
        timeLimitSeconds: true,
        availableFrom: true,
        availableUntil: true,
      },
      where: eq(assessment.courseId, courseId),
      orderBy: [asc(assessment.createdAt)],
    })
    const assessmentIds = assessmentRows.map((row) => row.id)
    const attemptRows = assessmentIds.length
      ? await db.query.assessmentAttempt.findMany({
          columns: {
            id: true,
            assessmentId: true,
            status: true,
            scorePercent: true,
            passed: true,
            startedAt: true,
            submittedAt: true,
            releasedAt: true,
          },
          where: and(
            eq(assessmentAttempt.enrollmentId, enrollmentRow.id),
            inArray(assessmentAttempt.assessmentId, assessmentIds)
          ),
          orderBy: [asc(assessmentAttempt.startedAt)],
        })
      : []
    const attemptsByAssessment = new Map<string, typeof attemptRows>()
    for (const attempt of attemptRows) {
      const list = attemptsByAssessment.get(attempt.assessmentId) ?? []
      list.push(attempt)
      attemptsByAssessment.set(attempt.assessmentId, list)
    }

    const assignmentRows = await db.query.assignment.findMany({
      columns: {
        id: true,
        title: true,
        deadlineAt: true,
        maxMarks: true,
        allowLate: true,
        requiredForCompletion: true,
      },
      where: eq(assignment.courseId, courseId),
      orderBy: [asc(assignment.deadlineAt)],
    })
    const assignmentIds = assignmentRows.map((row) => row.id)
    const submissionRows = assignmentIds.length
      ? await db.query.assignmentSubmission.findMany({
          columns: {
            id: true,
            assignmentId: true,
            status: true,
            gradeMarks: true,
            submittedAt: true,
            gradedAt: true,
          },
          where: and(
            eq(assignmentSubmission.enrollmentId, enrollmentRow.id),
            inArray(assignmentSubmission.assignmentId, assignmentIds)
          ),
        })
      : []
    const submissionByAssignment = new Map(
      submissionRows.map((row) => [row.assignmentId, row] as const)
    )

    return {
      ...courseRow,
      modules: courseRow.modules.map((mod) => ({
        ...mod,
        lessons: mod.lessons.map(decorate),
      })),
      enrollment: {
        id: enrollmentRow.id,
        status: enrollmentRow.status,
        enrolledAt: enrollmentRow.enrolledAt,
        completedAt: enrollmentRow.completedAt,
      },
      certificate: certificateRow
        ? {
            id: certificateRow.id,
            certificateNumber: certificateRow.certificateNumber,
            verificationCode: certificateRow.verificationCode,
            status: certificateRow.status,
            issuedAt: certificateRow.issuedAt,
          }
        : null,
      assessments: assessmentRows.map((row) => {
        const attempts = attemptsByAssessment.get(row.id) ?? []
        const bestReleased = [...attempts]
          .reverse()
          .find((item) => item.status === "released")
        return {
          id: row.id,
          title: row.title,
          lessonId: row.lessonId,
          requiredForCompletion: row.requiredForCompletion,
          passingScorePercent: row.passingScorePercent,
          maxAttempts: row.maxAttempts,
          timeLimitSeconds: row.timeLimitSeconds,
          availableFrom: row.availableFrom,
          availableUntil: row.availableUntil,
          attemptCount: attempts.length,
          latestStatus: attempts.at(-1)?.status ?? null,
          passed: bestReleased?.passed ?? null,
          scorePercent:
            bestReleased?.status === "released"
              ? bestReleased.scorePercent
              : null,
        }
      }),
      assignments: assignmentRows.map((row) => {
        const submission = submissionByAssignment.get(row.id)
        return {
          id: row.id,
          title: row.title,
          deadlineAt: row.deadlineAt,
          maxMarks: row.maxMarks,
          allowLate: row.allowLate,
          requiredForCompletion: row.requiredForCompletion,
          submissionStatus: submission?.status ?? null,
          gradeMarks: submission?.gradeMarks ?? null,
          submittedAt: submission?.submittedAt ?? null,
        }
      }),
      lessons: lessons.map(decorate),
      progress: summarizeProgress(lessons, enrollmentRow.status, completedIds),
    }
  }

  /** Loads the course's modules + lessons in course order inside a transaction. */
  private async loadCourseStructure(
    tx: DatabaseTransaction,
    courseId: string
  ): Promise<CourseStructure> {
    const modules = await tx
      .select({ id: courseModule.id, position: courseModule.position })
      .from(courseModule)
      .where(eq(courseModule.courseId, courseId))
      .orderBy(asc(courseModule.position))
    const moduleIds = modules.map((m) => m.id)
    const lessons: LessonStructureRow[] = moduleIds.length
      ? await tx
          .select({
            id: lesson.id,
            moduleId: lesson.moduleId,
            isMandatory: lesson.isMandatory,
            requireSequential: lesson.requireSequential,
            position: lesson.position,
          })
          .from(lesson)
          .where(inArray(lesson.moduleId, moduleIds))
          .orderBy(asc(lesson.position))
      : []
    return { modules, lessons: orderLessonsByCourse(modules, lessons) }
  }

  /**
   * The single lesson-completion writer shared by "mark complete" and
   * video-threshold completion (LRN-003, CNT-007). Enforces the sequential
   * prerequisite, records an idempotent `lesson_progress` row, and, when every
   * mandatory lesson is complete, writes the completion record, completes the
   * enrollment, and issues the certificate — all inside the caller's transaction.
   */
  private async writeLessonCompletion(
    tx: DatabaseTransaction,
    actorId: string,
    enrollmentRow: EnrollmentRow,
    courseId: string,
    lessonId: string,
    structure: CourseStructure,
    options: { enforceSequential?: boolean } = {}
  ): Promise<{
    completedIds: Set<string>
    completedAtByLesson: Map<string, Date>
    completed: boolean
    issuedCertificateId: string | null
  }> {
    const { enforceSequential = true } = options
    const orderedLessons = structure.lessons
    const targetIndex = orderedLessons.findIndex((l) => l.id === lessonId)
    if (targetIndex < 0) {
      apiError(HttpStatus.NOT_FOUND, "Lesson not found")
    }
    const target = orderedLessons[targetIndex]!

    const completedRows = await tx
      .select({
        lessonId: lessonProgress.lessonId,
        completedAt: lessonProgress.completedAt,
      })
      .from(lessonProgress)
      .where(eq(lessonProgress.enrollmentId, enrollmentRow.id))
    const completedIds = new Set(completedRows.map((r) => r.lessonId))
    const completedAtByLesson = new Map(
      completedRows.map((r) => [r.lessonId, r.completedAt] as const)
    )

    if (enforceSequential && target.requireSequential) {
      const blocked = orderedLessons
        .slice(0, targetIndex)
        .some((earlier) => !completedIds.has(earlier.id))
      if (blocked) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "Complete the earlier lessons in this course first."
        )
      }
    }

    // Idempotent: record completion once; a repeat is a no-op.
    if (!completedIds.has(lessonId)) {
      const completedAt = new Date()
      await tx.insert(lessonProgress).values({
        id: crypto.randomUUID(),
        enrollmentId: enrollmentRow.id,
        lessonId,
        completedAt,
      })
      completedIds.add(lessonId)
      completedAtByLesson.set(lessonId, completedAt)
    }

    await this.audit?.record(
      {
        actorId,
        actorType: "USER",
        action: "LESSON_COMPLETED",
        resourceType: "enrollment",
        resourceId: enrollmentRow.id,
        newValues: { lessonId, courseId },
      },
      tx
    )

    const completion = await this.evaluateCompletion(
      tx,
      actorId,
      enrollmentRow.id,
      { structure, completedIds }
    )

    return { completedIds, completedAtByLesson, ...completion }
  }

  /**
   * Sole writer of enrollment `active → completed` (+ completion record and
   * certificate). Called after lesson completion, assessment release, and
   * assignment grade. Gates: all mandatory lessons + every required assessment
   * has a released passing attempt + every required assignment has a graded
   * submission (OD-6).
   */
  async evaluateCompletion(
    tx: DatabaseTransaction,
    actorId: string,
    enrollmentId: string,
    preload?: {
      structure?: CourseStructure
      completedIds?: Set<string>
    }
  ): Promise<{ completed: boolean; issuedCertificateId: string | null }> {
    const [enrollmentRow] = await tx
      .select()
      .from(enrollment)
      .where(eq(enrollment.id, enrollmentId))
      .for("update")
    if (!enrollmentRow) {
      apiError(HttpStatus.NOT_FOUND, "Enrollment not found")
    }
    if (enrollmentRow.status === "completed") {
      return { completed: true, issuedCertificateId: null }
    }
    if (enrollmentRow.status !== "active") {
      return { completed: false, issuedCertificateId: null }
    }

    const courseId = enrollmentRow.courseId
    const structure =
      preload?.structure ?? (await this.loadCourseStructure(tx, courseId))
    const completedIds =
      preload?.completedIds ??
      new Set(
        (
          await tx
            .select({ lessonId: lessonProgress.lessonId })
            .from(lessonProgress)
            .where(eq(lessonProgress.enrollmentId, enrollmentId))
        ).map((row) => row.lessonId)
      )

    const mandatoryLessons = structure.lessons.filter(
      (lessonRow) => lessonRow.isMandatory
    )
    const allMandatoryComplete = mandatoryLessons.every((lessonRow) =>
      completedIds.has(lessonRow.id)
    )
    if (!allMandatoryComplete) {
      return { completed: false, issuedCertificateId: null }
    }

    const requiredAssessments = await tx
      .select({ id: assessment.id })
      .from(assessment)
      .where(
        and(
          eq(assessment.courseId, courseId),
          eq(assessment.requiredForCompletion, true)
        )
      )
    if (requiredAssessments.length > 0) {
      const requiredIds = requiredAssessments.map((row) => row.id)
      const passedRows = await tx
        .selectDistinct({ assessmentId: assessmentAttempt.assessmentId })
        .from(assessmentAttempt)
        .where(
          and(
            eq(assessmentAttempt.enrollmentId, enrollmentId),
            inArray(assessmentAttempt.assessmentId, requiredIds),
            eq(assessmentAttempt.status, "released"),
            eq(assessmentAttempt.passed, true)
          )
        )
      if (passedRows.length < requiredIds.length) {
        return { completed: false, issuedCertificateId: null }
      }
    }

    const requiredAssignments = await tx
      .select({ id: assignment.id })
      .from(assignment)
      .where(
        and(
          eq(assignment.courseId, courseId),
          eq(assignment.requiredForCompletion, true)
        )
      )
    if (requiredAssignments.length > 0) {
      const requiredIds = requiredAssignments.map((row) => row.id)
      const gradedRows = await tx
        .selectDistinct({ assignmentId: assignmentSubmission.assignmentId })
        .from(assignmentSubmission)
        .where(
          and(
            eq(assignmentSubmission.enrollmentId, enrollmentId),
            inArray(assignmentSubmission.assignmentId, requiredIds),
            eq(assignmentSubmission.status, "graded")
          )
        )
      if (gradedRows.length < requiredIds.length) {
        return { completed: false, issuedCertificateId: null }
      }
    }

    const completedAt = new Date()
    await tx.insert(courseCompletionRecord).values({
      id: crypto.randomUUID(),
      enrollmentId,
      completedAt,
    })
    await tx
      .update(enrollment)
      .set({ status: "completed", completedAt })
      .where(eq(enrollment.id, enrollmentId))

    const issued = await insertCertificate(tx, {
      enrollmentId,
      employeeId: enrollmentRow.employeeId,
      courseId,
      issuedAt: completedAt,
    })
    await this.audit?.record(
      {
        actorId,
        actorType: "USER",
        action: "CERTIFICATE_ISSUED",
        resourceType: "certificate",
        resourceId: issued.id,
        newValues: {
          enrollmentId,
          certificateNumber: issued.certificateNumber,
        },
      },
      tx
    )
    await this.audit?.record(
      {
        actorId,
        actorType: "USER",
        action: "ENROLLMENT_COMPLETED",
        resourceType: "enrollment",
        resourceId: enrollmentId,
        newValues: { courseId, status: "completed" },
      },
      tx
    )
    return { completed: true, issuedCertificateId: issued.id }
  }

  private computeVideoPercent(
    positionSeconds: number,
    durationSeconds: number | null
  ): number {
    if (!durationSeconds || durationSeconds <= 0) return 0
    const ratio = (positionSeconds / durationSeconds) * 100
    return Math.max(0, Math.min(100, Math.round(ratio)))
  }

  /**
   * Marks one lesson complete for the actor's own enrollment (BR-004, LRN-003,
   * LRN-005, CNT-005, CNT-007). Enforces sequential prerequisites, timestamps
   * the completion, then calls `evaluateCompletion` (mandatory lessons +
   * required assessment/assignment gates) in the same transaction.
   */
  async completeLesson(actorId: string, lessonId: string, conditions: SQL) {
    const lessonRow = await db.query.lesson.findFirst({
      where: eq(lesson.id, lessonId),
      with: { module: { columns: { courseId: true } } },
    })
    if (!lessonRow) {
      apiError(HttpStatus.NOT_FOUND, "Lesson not found")
    }
    const courseId = lessonRow.module.courseId

    let issuedCertificateId: string | null = null
    const body = await db.transaction(async (tx) => {
      const enrollmentRow = await this.lockContentEnrollment(
        tx,
        actorId,
        courseId,
        conditions,
        "active"
      )
      await this.authz.assert(
        actorId,
        "update",
        an("Enrollment", enrollmentRow),
        ["status", "completedAt"]
      )

      const structure = await this.loadCourseStructure(tx, courseId)
      const {
        completedIds,
        completedAtByLesson,
        completed,
        issuedCertificateId: issuedId,
      } = await this.writeLessonCompletion(
        tx,
        actorId,
        enrollmentRow,
        courseId,
        lessonId,
        structure
      )
      issuedCertificateId = issuedId

      const progress = summarizeProgress(
        structure.lessons,
        completed ? "completed" : "active",
        completedIds
      )

      return {
        lessonId,
        lessonProgress: {
          lessonId,
          completedAt: completedAtByLesson.get(lessonId) ?? null,
        },
        progress,
        completed,
      }
    })
    await this.afterCertificateIssued(issuedCertificateId)
    return body
  }

  /**
   * Records a learner's playback position and watched progress for a lesson
   * video (LRN-004, LRN-007). Persists `video_progress` (mutable, per enrollment
   * + lesson) and, once watched percent crosses the video's completion
   * threshold, completes the lesson through the shared completion path — so a
   * mandatory video lesson advances course progress and can trigger the
   * certificate exactly like any other lesson (CNT-007). Sequential rules still
   * apply; a locked predecessor blocks completion. All in one transaction.
   */
  async recordVideoProgress(
    actorId: string,
    lessonId: string,
    input: { positionSeconds: number; durationSeconds?: number },
    conditions: SQL
  ) {
    const lessonRow = await db.query.lesson.findFirst({
      where: eq(lesson.id, lessonId),
      with: { module: { columns: { courseId: true } } },
    })
    if (!lessonRow) {
      apiError(HttpStatus.NOT_FOUND, "Lesson not found")
    }
    const courseId = lessonRow.module.courseId

    let issuedCertificateId: string | null = null
    const body = await db.transaction(async (tx) => {
      const enrollmentRow = await this.lockContentEnrollment(
        tx,
        actorId,
        courseId,
        conditions,
        "content"
      )
      await this.authz.assert(
        actorId,
        "update",
        an("Enrollment", enrollmentRow),
        ["status", "completedAt"]
      )

      const videoRow = await tx.query.lessonVideo.findFirst({
        where: eq(lessonVideo.lessonId, lessonId),
      })
      if (!videoRow) {
        apiError(HttpStatus.NOT_FOUND, "Video not found")
      }

      const duration = videoRow.durationSeconds ?? input.durationSeconds ?? null
      const percent = this.computeVideoPercent(input.positionSeconds, duration)
      const threshold = videoRow.completionThresholdPercent
      const meetsThreshold = percent >= threshold
      const alreadyCompleted = enrollmentRow.status === "completed"

      // Upsert the mutable viewing-progress row (unique per enrollment+lesson).
      await tx
        .insert(videoProgress)
        .values({
          id: crypto.randomUUID(),
          enrollmentId: enrollmentRow.id,
          lessonId,
          positionSeconds: input.positionSeconds,
          durationSeconds: duration,
          percent,
        })
        .onConflictDoUpdate({
          target: [videoProgress.enrollmentId, videoProgress.lessonId],
          set: {
            positionSeconds: input.positionSeconds,
            durationSeconds: duration,
            percent,
          },
        })

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "VIDEO_PROGRESS",
          resourceType: "enrollment",
          resourceId: enrollmentRow.id,
          newValues: { lessonId, courseId, percent },
        },
        tx
      )

      const structure = await this.loadCourseStructure(tx, courseId)
      const completedRows = await tx
        .select({ lessonId: lessonProgress.lessonId })
        .from(lessonProgress)
        .where(eq(lessonProgress.enrollmentId, enrollmentRow.id))
      let completedIds = new Set(completedRows.map((r) => r.lessonId))
      let completed = alreadyCompleted
      let lessonCompleted = completedIds.has(lessonId)

      if (meetsThreshold && !alreadyCompleted) {
        // Threshold reached on an active enrollment: complete through the
        // shared path (sequential rule + completion/certificate transaction).
        // Watching is always allowed and the position is already saved above;
        // completion still follows the sequential rule, so a locked predecessor
        // leaves the lesson incomplete without erroring the progress POST.
        const targetIndex = structure.lessons.findIndex(
          (l) => l.id === lessonId
        )
        const blocked =
          targetIndex >= 0 &&
          structure.lessons[targetIndex]!.requireSequential &&
          structure.lessons
            .slice(0, targetIndex)
            .some((earlier) => !completedIds.has(earlier.id))
        if (!blocked) {
          const result = await this.writeLessonCompletion(
            tx,
            actorId,
            enrollmentRow,
            courseId,
            lessonId,
            structure
          )
          completedIds = result.completedIds
          completed = result.completed
          issuedCertificateId = result.issuedCertificateId
          lessonCompleted = true
        }
      }

      const progress = summarizeProgress(
        structure.lessons,
        completed ? "completed" : "active",
        completedIds
      )

      return {
        percent,
        videoCompleted: meetsThreshold,
        lessonCompleted,
        progress,
        completed,
      }
    })
    await this.afterCertificateIssued(issuedCertificateId)
    return body
  }
}
