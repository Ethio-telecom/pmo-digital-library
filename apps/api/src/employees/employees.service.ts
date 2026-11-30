import { AuthzService, an } from "@et/authz"
import type {
  EmployeeInput,
  EmployeeListQuery,
  EmployeeUpdateInput,
} from "@et/contracts"
import {
  type DatabaseTransaction,
  db,
  department,
  employee,
  section,
  user,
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
  isNull,
  not,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import {
  type AuditRecorder,
  auditChanges,
  InjectAudit,
} from "../common/audit.port.js"
import {
  dateFilter,
  escapeLike,
  type ListFilterRule,
  paginate,
  textFilter,
  textMatch,
} from "../common/list-query.js"
import { apiError } from "../http/api-error.js"
import { employeeOrgScope } from "./employee-org-scope.js"

const userColumns = {
  id: true,
  name: true,
  email: true,
} as const

const employeeName = sql`(select ${user.name} from ${user} where ${user.id} = ${employee.id})`
const employeeEmail = sql`(select ${user.email} from ${user} where ${user.id} = ${employee.id})`

const employeeSectionWith = {
  columns: { id: true, name: true, departmentId: true },
  with: {
    department: { columns: { id: true, name: true } },
  },
} as const

function serializeEmployee<
  T extends {
    user: { id: string; name: string; email: string } | null
    section?: {
      id: string
      name: string
      departmentId: string
      department: { id: string; name: string } | null
    } | null
  },
>(row: T) {
  const { user: linkedUser, section: sec, ...rest } = row
  return {
    ...rest,
    name: linkedUser?.name ?? "",
    email: linkedUser?.email ?? "",
    sectionName: sec?.name ?? null,
    departmentId: sec?.departmentId ?? sec?.department?.id ?? null,
    departmentName: sec?.department?.name ?? null,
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

function sectionNameFilter(rule: ListFilterRule): SQL {
  if (
    rule.operator === "equals" &&
    (rule.value === "" || rule.value === "null")
  ) {
    return isNull(employee.sectionId)
  }
  const { predicate, negate } = textMatch(section.name, rule)
  const match = exists(
    db
      .select({ id: sql`1` })
      .from(section)
      .where(and(eq(section.id, employee.sectionId), predicate))
  )
  return negate ? not(match) : match
}

function departmentNameFilter(rule: ListFilterRule): SQL {
  if (
    rule.operator === "equals" &&
    (rule.value === "" || rule.value === "null")
  ) {
    return isNull(employee.sectionId)
  }
  const { predicate, negate } = textMatch(department.name, rule)
  const match = exists(
    db
      .select({ id: sql`1` })
      .from(section)
      .innerJoin(department, eq(department.id, section.departmentId))
      .where(and(eq(section.id, employee.sectionId), predicate))
  )
  return negate ? not(match) : match
}

function employeeFilter(rule: ListFilterRule): SQL {
  switch (rule.field) {
    case "name":
      return userTextFilter(user.name, rule)
    case "email":
      return userTextFilter(user.email, rule)
    case "sectionName":
      return sectionNameFilter(rule)
    case "departmentName":
      return departmentNameFilter(rule)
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

  async page(actorId: string, query: EmployeeListQuery, conditions: SQL) {
    const scoped = await employeeOrgScope(this.authz, actorId, conditions)
    const filters = [scoped]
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
            with: {
              user: { columns: userColumns },
              section: employeeSectionWith,
            },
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

  async findOne(actorId: string, id: string, conditions: SQL) {
    const scoped = await employeeOrgScope(this.authz, actorId, conditions)
    const row = await db.query.employee.findFirst({
      where: and(scoped, eq(employee.id, id)),
      with: {
        user: { columns: userColumns },
        section: employeeSectionWith,
      },
    })

    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Employee not found")
    }

    return serializeEmployee(row)
  }

  private async assertSectionExists(
    tx: DatabaseTransaction,
    sectionId: string | null | undefined
  ) {
    if (!sectionId) return
    const row = await tx.query.section.findFirst({
      columns: { id: true },
      where: eq(section.id, sectionId),
    })
    if (!row) {
      apiError(HttpStatus.BAD_REQUEST, "Section not found")
    }
  }

  async create(actorId: string, input: EmployeeInput) {
    const candidate = {
      id: input.userId,
      employeeNumber: input.employeeNumber,
      sectionId: input.sectionId,
    }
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

      await this.assertSectionExists(tx, input.sectionId)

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
        .values({
          id: input.userId,
          employeeNumber: input.employeeNumber,
          sectionId: input.sectionId,
        })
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
            sectionId: row.sectionId,
          },
        },
        tx
      )

      const sec = row.sectionId
        ? await tx.query.section.findFirst({
            where: eq(section.id, row.sectionId),
            columns: { id: true, name: true, departmentId: true },
            with: {
              department: { columns: { id: true, name: true } },
            },
          })
        : null

      return serializeEmployee({
        ...row,
        user: linkedUser,
        section: sec ?? null,
      })
    })
  }

  async update(
    actorId: string,
    id: string,
    input: EmployeeUpdateInput,
    conditions: SQL
  ) {
    const scoped = await employeeOrgScope(this.authz, actorId, conditions)
    return await db.transaction(async (tx) => {
      const existing = await tx.query.employee.findFirst({
        where: and(scoped, eq(employee.id, id)),
        with: {
          user: { columns: userColumns },
          section: employeeSectionWith,
        },
      })
      if (!existing) {
        apiError(HttpStatus.NOT_FOUND, "Employee not found")
      }

      await this.authz.assert(
        actorId,
        "update",
        an("Employee", existing),
        Object.keys(input)
      )

      if (input.sectionId !== undefined) {
        await this.assertSectionExists(tx, input.sectionId)
      }

      if (
        input.employeeNumber &&
        input.employeeNumber !== existing.employeeNumber
      ) {
        const dup = await tx.query.employee.findFirst({
          columns: { id: true },
          where: eq(employee.employeeNumber, input.employeeNumber),
        })
        if (dup && dup.id !== id) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "An employee with this number already exists."
          )
        }
      }

      const [row] = await tx
        .update(employee)
        .set({
          ...(input.employeeNumber !== undefined
            ? { employeeNumber: input.employeeNumber }
            : {}),
          ...(input.sectionId !== undefined
            ? { sectionId: input.sectionId }
            : {}),
        })
        .where(eq(employee.id, id))
        .returning()
      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to update employee")
      }

      const changes = auditChanges(
        {
          employeeNumber: existing.employeeNumber,
          sectionId: existing.sectionId,
        },
        {
          employeeNumber: row.employeeNumber,
          sectionId: row.sectionId,
        }
      )
      if (changes) {
        await this.audit?.record(
          {
            actorId,
            actorType: "USER",
            action: "EMPLOYEE_UPDATED",
            resourceType: "employee",
            resourceId: row.id,
            ...changes,
          },
          tx
        )
      }

      const sec = row.sectionId
        ? await tx.query.section.findFirst({
            where: eq(section.id, row.sectionId),
            columns: { id: true, name: true, departmentId: true },
            with: {
              department: { columns: { id: true, name: true } },
            },
          })
        : null

      return serializeEmployee({
        ...row,
        user: existing.user,
        section: sec ?? null,
      })
    })
  }
}
