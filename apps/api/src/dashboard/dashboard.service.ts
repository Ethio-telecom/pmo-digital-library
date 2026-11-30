import { AuthzService } from "@et/authz"
import { certificate, course, db, employee, enrollment } from "@et/db"
import { Inject, Injectable } from "@nestjs/common"
import { and, eq, gte, type SQL, sql } from "drizzle-orm"
import { employeeOrgScope } from "../employees/employee-org-scope.js"
import { enrollmentOrgScope } from "../enrollments/enrollment-org-scope.js"

const countWhere = (condition: SQL) =>
  sql<number>`count(*) filter (where ${condition})`.mapWith(Number)

const dateKey = (date: Date) => date.toISOString().slice(0, 10)

/**
 * Product dashboard for the learning loop. Every count and chart is scoped by
 * the actor's read conditions, so an admin sees the whole catalog while a
 * learner sees only their own enrollments and certificates.
 */
@Injectable()
export class DashboardService {
  constructor(@Inject(AuthzService) private readonly authz: AuthzService) {}

  async summary(userId: string) {
    const ability = await this.authz.abilityForUser(userId)
    const courseScope = this.authz.conditions(ability, "read", "Course")
    const employeeScope = await employeeOrgScope(
      this.authz,
      userId,
      this.authz.conditions(ability, "read", "Employee")
    )
    const enrollmentScope = await enrollmentOrgScope(
      this.authz,
      userId,
      this.authz.conditions(ability, "read", "Enrollment")
    )
    const certificateScope = this.authz.conditions(
      ability,
      "read",
      "Certificate"
    )

    const now = new Date()
    const firstDay = new Date(now)
    firstDay.setUTCDate(firstDay.getUTCDate() - 89)
    firstDay.setUTCHours(0, 0, 0, 0)

    const enrollmentDay = sql<string>`to_char(${enrollment.createdAt}, 'YYYY-MM-DD')`
    const certificateDay = sql<string>`to_char(${certificate.issuedAt}, 'YYYY-MM-DD')`

    const [
      courseStats,
      employeeStats,
      enrollmentStats,
      certificateStats,
      enrollmentDays,
      certificateDays,
      topCourses,
    ] = await Promise.all([
      db
        .select({
          total: sql<number>`count(*)`.mapWith(Number),
          published: countWhere(eq(course.status, "published")),
        })
        .from(course)
        .where(courseScope),

      db
        .select({ total: sql<number>`count(*)`.mapWith(Number) })
        .from(employee)
        .where(employeeScope),

      db
        .select({
          total: sql<number>`count(*)`.mapWith(Number),
          active: countWhere(eq(enrollment.status, "active")),
          completed: countWhere(eq(enrollment.status, "completed")),
        })
        .from(enrollment)
        .where(enrollmentScope),

      db
        .select({ total: sql<number>`count(*)`.mapWith(Number) })
        .from(certificate)
        .where(certificateScope),

      db
        .select({
          date: enrollmentDay,
          count: sql<number>`count(*)`.mapWith(Number),
        })
        .from(enrollment)
        .where(and(enrollmentScope, gte(enrollment.createdAt, firstDay)))
        .groupBy(enrollmentDay),

      db
        .select({
          date: certificateDay,
          count: sql<number>`count(*)`.mapWith(Number),
        })
        .from(certificate)
        .where(and(certificateScope, gte(certificate.issuedAt, firstDay)))
        .groupBy(certificateDay),

      db
        .select({
          title: course.title,
          enrollments: sql<number>`count(*)`.mapWith(Number),
        })
        .from(enrollment)
        .innerJoin(course, eq(course.id, enrollment.courseId))
        .where(and(enrollmentScope, courseScope))
        .groupBy(course.id, course.title)
        .orderBy(sql`count(*) desc`)
        .limit(7),
    ])

    const enrollmentCount = enrollmentStats[0]?.total ?? 0
    const completedCount = enrollmentStats[0]?.completed ?? 0

    const daily = new Map<
      string,
      { date: string; enrollments: number; certificates: number }
    >()
    for (let offset = 89; offset >= 0; offset--) {
      const date = new Date(now)
      date.setUTCDate(date.getUTCDate() - offset)
      const key = dateKey(date)
      daily.set(key, { date: key, enrollments: 0, certificates: 0 })
    }
    for (const row of enrollmentDays) {
      const point = daily.get(row.date)
      if (point) point.enrollments = row.count
    }
    for (const row of certificateDays) {
      const point = daily.get(row.date)
      if (point) point.certificates = row.count
    }

    return {
      stats: {
        courseCount: courseStats[0]?.total ?? 0,
        publishedCourseCount: courseStats[0]?.published ?? 0,
        employeeCount: employeeStats[0]?.total ?? 0,
        enrollmentCount,
        activeEnrollmentCount: enrollmentStats[0]?.active ?? 0,
        completedEnrollmentCount: completedCount,
        completionPercent:
          enrollmentCount === 0
            ? 0
            : Math.round((completedCount / enrollmentCount) * 100),
        certificateCount: certificateStats[0]?.total ?? 0,
      },
      daily: [...daily.values()],
      enrollmentStatus: [
        { status: "active" as const, count: enrollmentStats[0]?.active ?? 0 },
        {
          status: "completed" as const,
          count: enrollmentStats[0]?.completed ?? 0,
        },
      ],
      topCourses,
    }
  }
}
