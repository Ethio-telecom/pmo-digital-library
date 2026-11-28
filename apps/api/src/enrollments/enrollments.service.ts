import { AuthzService, an } from "@et/authz"
import {
  ENROLLMENT_STATUS_LABELS,
  type EnrollmentInput,
  type EnrollmentListQuery,
} from "@et/contracts"
import {
  certificate,
  course,
  courseCompletionRecord,
  courseModule,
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
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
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
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  async page(query: EnrollmentListQuery, conditions: SQL) {
    const filters: SQL[] = [conditions]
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

    return await db.transaction(async (tx) => {
      const courseRow = await tx.query.course.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, input.courseId),
      })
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
        where: (table, { eq: eqOp }) => eqOp(table.id, input.employeeId),
      })
      if (!employeeRow) {
        apiError(HttpStatus.BAD_REQUEST, "Employee not found")
      }

      const duplicate = await tx.query.enrollment.findFirst({
        columns: { id: true },
        where: (table, { and: andOp, eq: eqOp }) =>
          andOp(
            eqOp(table.employeeId, input.employeeId),
            eqOp(table.courseId, input.courseId),
            eqOp(table.status, "active")
          ),
      })
      if (duplicate) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "This employee is already actively enrolled in this course."
        )
      }

      if (courseRow.capacity != null) {
        const [active] = await tx
          .select({ value: count() })
          .from(enrollment)
          .where(
            and(
              eq(enrollment.courseId, input.courseId),
              eq(enrollment.status, "active")
            )
          )
        if ((active?.value ?? 0) >= courseRow.capacity) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "This course has reached its enrollment capacity."
          )
        }
      }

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

  /** Learner home: the actor's own enrollments with course and progress. */
  async myCourses(conditions: SQL) {
    const rows = await db.query.enrollment.findMany({
      where: conditions,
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

  /** Learner course player data, gated on the actor's own enrollment. */
  async learnerCourse(courseId: string, conditions: SQL) {
    const enrollmentRow = await db.query.enrollment.findFirst({
      where: and(conditions, eq(enrollment.courseId, courseId)),
    })

    if (!enrollmentRow) {
      const courseExists = await db.query.course.findFirst({
        columns: { id: true },
        where: eq(course.id, courseId),
      })
      if (!courseExists) {
        apiError(HttpStatus.NOT_FOUND, "Course not found")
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

    const mandatoryLessons = structure.lessons.filter((l) => l.isMandatory)
    const allMandatoryComplete = mandatoryLessons.every((l) =>
      completedIds.has(l.id)
    )
    let completed = false

    if (allMandatoryComplete) {
      const completedAt = new Date()
      await tx.insert(courseCompletionRecord).values({
        id: crypto.randomUUID(),
        enrollmentId: enrollmentRow.id,
        completedAt,
      })
      await tx
        .update(enrollment)
        .set({ status: "completed", completedAt })
        .where(eq(enrollment.id, enrollmentRow.id))

      // Issue the certificate in the same transaction (CRT-001). UNIQUE on
      // enrollmentId + the active→completed guard keep this to exactly once.
      const issued = await insertCertificate(tx, {
        enrollmentId: enrollmentRow.id,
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
            enrollmentId: enrollmentRow.id,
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
          resourceId: enrollmentRow.id,
          newValues: { courseId, status: "completed" },
        },
        tx
      )
      completed = true
    }

    return { completedIds, completedAtByLesson, completed }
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
   * the completion, and, when every mandatory lesson is done, writes the
   * completion record and moves the enrollment to `completed` — all in one
   * transaction so completion is deterministic and idempotent.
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

    return await db.transaction(async (tx) => {
      // Row-lock the actor's own enrollment in this course (scope via conditions).
      const [enrollmentRow] = await tx
        .select()
        .from(enrollment)
        .where(and(conditions, eq(enrollment.courseId, courseId)))
        .for("update")

      if (!enrollmentRow) {
        apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
      }
      await this.authz.assert(
        actorId,
        "update",
        an("Enrollment", enrollmentRow),
        ["status", "completedAt"]
      )
      if (enrollmentRow.status === "completed") {
        apiError(HttpStatus.BAD_REQUEST, "This course is already completed.")
      }

      const structure = await this.loadCourseStructure(tx, courseId)
      const { completedIds, completedAtByLesson, completed } =
        await this.writeLessonCompletion(
          tx,
          actorId,
          enrollmentRow,
          courseId,
          lessonId,
          structure
        )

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

    return await db.transaction(async (tx) => {
      const [enrollmentRow] = await tx
        .select()
        .from(enrollment)
        .where(and(conditions, eq(enrollment.courseId, courseId)))
        .for("update")
      if (!enrollmentRow) {
        apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
      }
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
  }
}
