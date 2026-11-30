import { AuthzService, an } from "@et/authz"
import type {
  DepartmentInput,
  DepartmentListQuery,
  DepartmentUpdateInput,
} from "@et/contracts"
import { db, department, employee } from "@et/db"
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
import { and, asc, count, desc, eq, ilike, ne, type SQL } from "drizzle-orm"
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
} from "../common/list-query.js"
import { apiError } from "../http/api-error.js"

const departmentSortColumns = {
  name: department.name,
  createdAt: department.createdAt,
} as const

function departmentFilter(rule: ListFilterRule): SQL {
  switch (rule.field) {
    case "createdAt":
      return dateFilter(department.createdAt, rule)
    default:
      return textFilter(department.name, rule)
  }
}

function serializeDepartment<
  T extends {
    manager: {
      employeeNumber: string
      user: { name: string; email: string } | null
    } | null
  },
>(row: T) {
  const { manager, ...rest } = row
  return {
    ...rest,
    managerEmployeeNumber: manager?.employeeNumber ?? null,
    managerName: manager?.user?.name ?? null,
    managerEmail: manager?.user?.email ?? null,
  }
}

@Injectable()
export class DepartmentsService {
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  async page(query: DepartmentListQuery, conditions: SQL) {
    const filters: SQL[] = [conditions]
    if (query.search) {
      filters.push(ilike(department.name, `%${escapeLike(query.search)}%`))
    }
    filters.push(...query.filter.map(departmentFilter))
    const where = and(...filters)
    const order = query.sort.direction === "asc" ? asc : desc

    return await paginate(
      query,
      async (window) =>
        (
          await db.query.department.findMany({
            where,
            with: {
              manager: {
                columns: { employeeNumber: true },
                with: {
                  user: { columns: { name: true, email: true } },
                },
              },
            },
            orderBy: [
              order(departmentSortColumns[query.sort.field]),
              order(department.id),
            ],
            ...window,
          })
        ).map(serializeDepartment),
      () => db.select({ value: count() }).from(department).where(where)
    )
  }

  async findOne(id: string, conditions: SQL) {
    const row = await db.query.department.findFirst({
      where: and(conditions, eq(department.id, id)),
      with: {
        manager: {
          columns: { employeeNumber: true },
          with: { user: { columns: { name: true, email: true } } },
        },
      },
    })
    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Department not found")
    }
    return serializeDepartment(row)
  }

  async create(actorId: string, input: DepartmentInput) {
    const candidate = {
      id: crypto.randomUUID(),
      name: input.name,
      managerId: input.managerId,
    }
    await this.authz.assert(actorId, "create", an("Department", candidate), [
      ...Object.keys(input),
    ])

    return await db.transaction(async (tx) => {
      if (input.managerId) {
        const manager = await tx.query.employee.findFirst({
          columns: { id: true },
          where: eq(employee.id, input.managerId),
        })
        if (!manager) {
          apiError(HttpStatus.BAD_REQUEST, "Manager employee not found")
        }
      }

      const existing = await tx.query.department.findFirst({
        columns: { id: true },
        where: eq(department.name, input.name),
      })
      if (existing) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "A department with this name already exists."
        )
      }

      const [row] = await tx
        .insert(department)
        .values({
          id: candidate.id,
          name: input.name,
          managerId: input.managerId,
        })
        .returning()
      if (!row) {
        apiError(
          HttpStatus.INTERNAL_SERVER_ERROR,
          "Unable to create department"
        )
      }

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "DEPARTMENT_CREATED",
          resourceType: "department",
          resourceId: row.id,
          newValues: { name: row.name, managerId: row.managerId },
        },
        tx
      )

      const full = await tx.query.department.findFirst({
        where: eq(department.id, row.id),
        with: {
          manager: {
            columns: { employeeNumber: true },
            with: { user: { columns: { name: true, email: true } } },
          },
        },
      })
      return serializeDepartment(full!)
    })
  }

  async update(actorId: string, id: string, input: DepartmentUpdateInput) {
    return await db.transaction(async (tx) => {
      const existing = await tx.query.department.findFirst({
        where: eq(department.id, id),
      })
      if (!existing) {
        apiError(HttpStatus.NOT_FOUND, "Department not found")
      }

      await this.authz.assert(
        actorId,
        "update",
        an("Department", existing),
        Object.keys(input)
      )

      if (input.managerId) {
        const manager = await tx.query.employee.findFirst({
          columns: { id: true },
          where: eq(employee.id, input.managerId),
        })
        if (!manager) {
          apiError(HttpStatus.BAD_REQUEST, "Manager employee not found")
        }
      }

      if (input.name && input.name !== existing.name) {
        const dup = await tx.query.department.findFirst({
          columns: { id: true },
          where: and(eq(department.name, input.name), ne(department.id, id)),
        })
        if (dup) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "A department with this name already exists."
          )
        }
      }

      const [row] = await tx
        .update(department)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.managerId !== undefined
            ? { managerId: input.managerId }
            : {}),
        })
        .where(eq(department.id, id))
        .returning()
      if (!row) {
        apiError(
          HttpStatus.INTERNAL_SERVER_ERROR,
          "Unable to update department"
        )
      }

      const changes = auditChanges(
        {
          name: existing.name,
          managerId: existing.managerId,
        },
        { name: row.name, managerId: row.managerId }
      )
      if (changes) {
        await this.audit?.record(
          {
            actorId,
            actorType: "USER",
            action: "DEPARTMENT_UPDATED",
            resourceType: "department",
            resourceId: row.id,
            ...changes,
          },
          tx
        )
      }

      const full = await tx.query.department.findFirst({
        where: eq(department.id, row.id),
        with: {
          manager: {
            columns: { employeeNumber: true },
            with: { user: { columns: { name: true, email: true } } },
          },
        },
      })
      return serializeDepartment(full!)
    })
  }
}
