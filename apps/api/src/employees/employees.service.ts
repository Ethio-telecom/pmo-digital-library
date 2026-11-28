import { AuthzService, an } from "@et/authz"
import type { EmployeeInput, EmployeeListQuery } from "@et/contracts"
import { db, employee, user } from "@et/db"
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  not,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import { type AuditRecorder, InjectAudit } from "../common/audit.port.js"
import {
  dateFilter,
  escapeLike,
  type ListFilterRule,
  paginate,
  textFilter,
  textMatch,
} from "../common/list-query.js"
import { apiError } from "../http/api-error.js"

const userColumns = {
  id: true,
  name: true,
  email: true,
} as const

const employeeName = sql`(select ${user.name} from ${user} where ${user.id} = ${employee.id})`
const employeeEmail = sql`(select ${user.email} from ${user} where ${user.id} = ${employee.id})`

function serializeEmployee<
  T extends { user: { id: string; name: string; email: string } | null },
>(row: T) {
  const { user: linkedUser, ...rest } = row
  return {
    ...rest,
    name: linkedUser?.name ?? "",
    email: linkedUser?.email ?? "",
  }
}

/** Matches the linked user's name/email through the shared primary key. */
function userTextFilter(
  column: typeof user.name | typeof user.email,
  rule: ListFilterRule
) {
  const { predicate, negate } = textMatch(column, rule)
  const match = exists(
    db
      .select({ id: sql`1` })
      .from(user)
      .where(and(eq(user.id, employee.id), predicate))
  )
  return negate ? not(match) : match
}

function employeeFilter(rule: ListFilterRule): SQL {
  switch (rule.field) {
    case "name":
      return userTextFilter(user.name, rule)
    case "email":
      return userTextFilter(user.email, rule)
    case "createdAt":
      return dateFilter(employee.createdAt, rule)
    default:
      return textFilter(employee.employeeNumber, rule)
  }
}

const employeeSortColumns = {
  employeeNumber: employee.employeeNumber,
  name: employeeName,
  email: employeeEmail,
  createdAt: employee.createdAt,
} as const

@Injectable()
export class EmployeesService {
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  async page(query: EmployeeListQuery, conditions: SQL) {
    const filters = [conditions]
    if (query.search) {
      const like = `%${escapeLike(query.search)}%`
      filters.push(
        or(
          ilike(employee.employeeNumber, like),
          exists(
            db
              .select({ id: sql`1` })
              .from(user)
              .where(
                and(
                  eq(user.id, employee.id),
                  or(ilike(user.name, like), ilike(user.email, like))
                )
              )
          )
        )!
      )
    }
    filters.push(...query.filter.map(employeeFilter))
    const where = and(...filters)
    const order = query.sort.direction === "asc" ? asc : desc

    return await paginate(
      query,
      async (window) =>
        (
          await db.query.employee.findMany({
            where,
            with: { user: { columns: userColumns } },
            orderBy: [
              order(employeeSortColumns[query.sort.field]),
              order(employee.id),
            ],
            ...window,
          })
        ).map(serializeEmployee),
      () => db.select({ value: count() }).from(employee).where(where)
    )
  }

  async findOne(id: string, conditions: SQL) {
    const row = await db.query.employee.findFirst({
      where: and(conditions, eq(employee.id, id)),
      with: { user: { columns: userColumns } },
    })

    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Employee not found")
    }

    return serializeEmployee(row)
  }

  async create(actorId: string, input: EmployeeInput) {
    const candidate = { id: input.userId, employeeNumber: input.employeeNumber }
    await this.authz.assert(actorId, "create", an("Employee", candidate), [
      ...Object.keys(input),
    ])

    return await db.transaction(async (tx) => {
      const linkedUser = await tx.query.user.findFirst({
        columns: userColumns,
        where: (userTable, { eq: eqOp }) => eqOp(userTable.id, input.userId),
      })

      if (!linkedUser) {
        apiError(HttpStatus.BAD_REQUEST, "User not found")
      }

      const existing = await tx.query.employee.findFirst({
        columns: { id: true },
        where: (table, { eq: eqOp }) =>
          eqOp(table.employeeNumber, input.employeeNumber),
      })

      if (existing) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "An employee with this number already exists."
        )
      }

      const [row] = await tx
        .insert(employee)
        .values({ id: input.userId, employeeNumber: input.employeeNumber })
        .returning()

      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create employee")
      }

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "EMPLOYEE_CREATED",
          resourceType: "employee",
          resourceId: row.id,
          newValues: {
            employeeNumber: row.employeeNumber,
            userId: row.id,
          },
        },
        tx
      )

      return serializeEmployee({ ...row, user: linkedUser })
    })
  }
}
