import type { CertificateListQuery } from "@et/contracts"
import { CERTIFICATE_STATUS_LABELS } from "@et/contracts"
import { certificate, course, db, employee, user } from "@et/db"
import { HttpStatus, Injectable } from "@nestjs/common"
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

const certificateSortColumns = {
  certificateNumber: certificate.certificateNumber,
  issuedAt: certificate.issuedAt,
} as const

/** Matches through a joined column by re-checking the FK link in an EXISTS. */
function certificateFilter(rule: ListFilterRule): SQL {
  switch (rule.field) {
    case "status":
      return inArray(
        certificate.status,
        matchingEnumValues(CERTIFICATE_STATUS_LABELS, rule) as never[]
      )
    case "issuedAt":
      return dateFilter(certificate.issuedAt, rule)
    case "employeeName": {
      const { predicate, negate } = textMatch(user.name, rule)
      const match = exists(
        db
          .select({ id: sql`1` })
          .from(employee)
          .innerJoin(user, eq(user.id, employee.id))
          .where(and(eq(employee.id, certificate.employeeId), predicate))
      )
      return negate ? sql`not ${match}` : match
    }
    case "courseTitle": {
      const { predicate, negate } = textMatch(course.title, rule)
      const match = exists(
        db
          .select({ id: sql`1` })
          .from(course)
          .where(and(eq(course.id, certificate.courseId), predicate))
      )
      return negate ? sql`not ${match}` : match
    }
    default:
      return textFilter(certificate.certificateNumber, rule)
  }
}

function serializeCertificate<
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

@Injectable()
export class CertificatesService {
  /** Certificates visible to the actor: all for admins, own only for learners. */
  async page(query: CertificateListQuery, conditions: SQL) {
    const filters: SQL[] = [conditions]
    if (query.search) {
      const like = `%${escapeLike(query.search)}%`
      filters.push(
        or(
          ilike(certificate.certificateNumber, like),
          exists(
            db
              .select({ id: sql`1` })
              .from(employee)
              .innerJoin(user, eq(user.id, employee.id))
              .where(
                and(
                  eq(employee.id, certificate.employeeId),
                  ilike(user.name, like)
                )
              )
          ),
          exists(
            db
              .select({ id: sql`1` })
              .from(course)
              .where(
                and(
                  eq(course.id, certificate.courseId),
                  or(ilike(course.code, like), ilike(course.title, like))
                )
              )
          )
        )!
      )
    }

    filters.push(...query.filter.map(certificateFilter))

    const where = and(...filters)
    const order = query.sort.direction === "asc" ? asc : desc

    return await paginate(
      query,
      async (window) =>
        (
          await db.query.certificate.findMany({
            where,
            with: {
              employee: {
                columns: { employeeNumber: true },
                with: { user: { columns: { name: true } } },
              },
              course: { columns: { code: true, title: true } },
            },
            orderBy: [
              order(certificateSortColumns[query.sort.field]),
              order(certificate.id),
            ],
            ...window,
          })
        ).map(serializeCertificate),
      () => db.select({ value: count() }).from(certificate).where(where)
    )
  }

  /**
   * Public verification by opaque code (CRT-006). Returns only non-sensitive
   * fields; an unknown code is a deliberate 404 so the caller can show a clear
   * "not found / invalid" result. `valid` reflects a currently issued status.
   */
  async verify(code: string) {
    const row = await db.query.certificate.findFirst({
      where: eq(certificate.verificationCode, code),
      with: {
        employee: { with: { user: { columns: { name: true } } } },
        course: { columns: { title: true } },
      },
    })

    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Certificate not found")
    }

    return {
      valid: row.status === "issued",
      certificateNumber: row.certificateNumber,
      learnerName: row.employee?.user?.name ?? "",
      courseTitle: row.course?.title ?? "",
      issuedAt: row.issuedAt,
      status: row.status,
    }
  }
}
