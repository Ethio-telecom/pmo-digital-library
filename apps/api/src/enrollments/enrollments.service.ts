import { AuthzService, an } from "@et/authz"
import {
  ENROLLMENT_STATUS_LABELS,
  type EnrollmentInput,
  type EnrollmentListQuery,
} from "@et/contracts"
import { course, db, employee, enrollment, user } from "@et/db"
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
      },
      orderBy: [desc(enrollment.createdAt)],
    })

    return rows.map((row) => {
      const lessons = row.course.modules.flatMap((mod) => mod.lessons)
      const { modules: _modules, ...courseRow } = row.course
      return {
        id: row.id,
        status: row.status,
        enrolledAt: row.enrolledAt,
        completedAt: row.completedAt,
        course: courseRow,
        progress: summarizeProgress(lessons, row.status, new Set()),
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
    return {
      ...courseRow,
      enrollment: {
        id: enrollmentRow.id,
        status: enrollmentRow.status,
        enrolledAt: enrollmentRow.enrolledAt,
        completedAt: enrollmentRow.completedAt,
      },
      progress: summarizeProgress(
        lessons,
        enrollmentRow.status,
        new Set<string>()
      ),
    }
  }
}
