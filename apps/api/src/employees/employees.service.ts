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
  inArray,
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

const userColumns = {
  id: true,
  name: true,
  email: true,
} as const

const employeeName = sql`(select ${user.name} from ${user} where ${user.id} = ${employee.id})`
const employeeEmail = sql`(select ${user.email} from ${user} where ${user.id} = ${employee.id})`

function serializeEmployee<
  T extends {
    user: { id: string; name: string; email: string } | null
    department?: { id: string; name: string } | null
  },
>(row: T) {
  const { user: linkedUser, department: dept, ...rest } = row
  return {
    ...rest,
    name: linkedUser?.name ?? "",
    email: linkedUser?.email ?? "",
    departmentName: dept?.name ?? null,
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
    case "departmentId":
      if (rule.operator === "equals") {
        return rule.value === "" || rule.value === "null"
          ? isNull(employee.departmentId)
          : eq(employee.departmentId, rule.value)
      }
      return textFilter(employee.departmentId, rule)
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

  /**
   * Managers with coarse Employee read are narrowed to departments they manage
   * (plus their own employee row). Admins with manage-all / manage Employee skip
   * this. Learners keep CASL self-scope only.
   */
  private async scopedEmployeeConditions(
    actorId: string,
    conditions: SQL
  ): Promise<SQL> {
    const ability = await this.authz.abilityForUser(actorId)
    if (ability.can("manage", "all") || ability.can("manage", "Employee")) {
      return conditions
    }

    const managed = await db.query.department.findMany({
      columns: { id: true },
      where: eq(department.managerId, actorId),
    })
    if (managed.length === 0) {
      return conditions
    }

    const departmentScope = or(
      inArray(
        employee.departmentId,
        managed.map((row) => row.id)
      ),
      eq(employee.id, actorId)
    )!
    return and(conditions, departmentScope)!
  }

  async page(actorId: string, query: EmployeeListQuery, conditions: SQL) {
    const scoped = await this.scopedEmployeeConditions(actorId, conditions)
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
              department: { columns: { id: true, name: true } },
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
    const scoped = await this.scopedEmployeeConditions(actorId, conditions)
    const row = await db.query.employee.findFirst({
      where: and(scoped, eq(employee.id, id)),
      with: {
        user: { columns: userColumns },
        department: { columns: { id: true, name: true } },
      },
    })

    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Employee not found")
    }

    return serializeEmployee(row)
  }

  private async assertDepartmentExists(
    tx: DatabaseTransaction,
    departmentId: string | null | undefined
  ) {
    if (!departmentId) return
    const row = await tx.query.department.findFirst({
      columns: { id: true },
      where: eq(department.id, departmentId),
    })
    if (!row) {
      apiError(HttpStatus.BAD_REQUEST, "Department not found")
    }
  }

  async create(actorId: string, input: EmployeeInput) {
    const candidate = {
      id: input.userId,
      employeeNumber: input.employeeNumber,
      departmentId: input.departmentId,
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

      await this.assertDepartmentExists(tx, input.departmentId)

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
          departmentId: input.departmentId,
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
            departmentId: row.departmentId,
          },
        },
        tx
      )

      const dept = row.departmentId
        ? await tx.query.department.findFirst({
            columns: { id: true, name: true },
            where: eq(department.id, row.departmentId),
          })
        : null

      return serializeEmployee({
        ...row,
        user: linkedUser,
        department: dept ?? null,
      })
    })
  }

  async update(actorId: string, id: string, input: EmployeeUpdateInput) {
    return await db.transaction(async (tx) => {
      const existing = await tx.query.employee.findFirst({
        where: eq(employee.id, id),
        with: {
          user: { columns: userColumns },
          department: { columns: { id: true, name: true } },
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

      if (input.departmentId !== undefined) {
        await this.assertDepartmentExists(tx, input.departmentId)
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
          ...(input.departmentId !== undefined
            ? { departmentId: input.departmentId }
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
          departmentId: existing.departmentId,
        },
        {
          employeeNumber: row.employeeNumber,
          departmentId: row.departmentId,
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

      const dept = row.departmentId
        ? await tx.query.department.findFirst({
            columns: { id: true, name: true },
            where: eq(department.id, row.departmentId),
          })
        : null

      return serializeEmployee({
        ...row,
        user: existing.user,
        department: dept ?? null,
      })
    })
  }
}
