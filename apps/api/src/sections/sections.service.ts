import { AuthzService, an } from "@et/authz"
import type {
  SectionInput,
  SectionListQuery,
  SectionUpdateInput,
} from "@et/contracts"
import { db, department, employee, section } from "@et/db"
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  ne,
  not,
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

const sectionSortColumns = {
  name: section.name,
  createdAt: section.createdAt,
} as const

function departmentNameFilter(rule: ListFilterRule): SQL {
  const { predicate, negate } = textMatch(department.name, rule)
  const match = exists(
    db
      .select({ id: sql`1` })
      .from(department)
      .where(and(eq(department.id, section.departmentId), predicate))
  )
  return negate ? not(match) : match
}

function sectionFilter(rule: ListFilterRule): SQL {
  switch (rule.field) {
    case "createdAt":
      return dateFilter(section.createdAt, rule)
    case "departmentName":
      return departmentNameFilter(rule)
    default:
      return textFilter(section.name, rule)
  }
}

function serializeSection<
  T extends {
    department: { name: string } | null
    manager: {
      employeeNumber: string
      user: { name: string; email: string } | null
    } | null
  },
>(row: T) {
  const { department: dept, manager, ...rest } = row
  return {
    ...rest,
    departmentName: dept?.name ?? null,
    managerEmployeeNumber: manager?.employeeNumber ?? null,
    managerName: manager?.user?.name ?? null,
    managerEmail: manager?.user?.email ?? null,
  }
}

const sectionWith = {
  department: { columns: { name: true } },
  manager: {
    columns: { employeeNumber: true },
    with: {
      user: { columns: { name: true, email: true } },
    },
  },
} as const

@Injectable()
export class SectionsService {
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  async page(query: SectionListQuery, conditions: SQL) {
    const filters: SQL[] = [conditions]
    if (query.departmentId) {
      filters.push(eq(section.departmentId, query.departmentId))
    }
    if (query.search) {
      filters.push(ilike(section.name, `%${escapeLike(query.search)}%`))
    }
    filters.push(...query.filter.map(sectionFilter))
    const where = and(...filters)
    const order = query.sort.direction === "asc" ? asc : desc

    return await paginate(
      query,
      async (window) =>
        (
          await db.query.section.findMany({
            where,
            with: sectionWith,
            orderBy: [
              order(sectionSortColumns[query.sort.field]),
              order(section.id),
            ],
            ...window,
          })
        ).map(serializeSection),
      () => db.select({ value: count() }).from(section).where(where)
    )
  }

  async findOne(id: string, conditions: SQL) {
    const row = await db.query.section.findFirst({
      where: and(conditions, eq(section.id, id)),
      with: sectionWith,
    })
    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Section not found")
    }
    return serializeSection(row)
  }

  async create(actorId: string, input: SectionInput) {
    const candidate = {
      id: crypto.randomUUID(),
      departmentId: input.departmentId,
      name: input.name,
      managerId: input.managerId,
    }
    await this.authz.assert(actorId, "create", an("Section", candidate), [
      ...Object.keys(input),
    ])

    return await db.transaction(async (tx) => {
      const parent = await tx.query.department.findFirst({
        columns: { id: true },
        where: eq(department.id, input.departmentId),
      })
      if (!parent) {
        apiError(HttpStatus.BAD_REQUEST, "Department not found")
      }

      if (input.managerId) {
        const manager = await tx.query.employee.findFirst({
          columns: { id: true },
          where: eq(employee.id, input.managerId),
        })
        if (!manager) {
          apiError(HttpStatus.BAD_REQUEST, "Manager employee not found")
        }
      }

      const existing = await tx.query.section.findFirst({
        columns: { id: true },
        where: and(
          eq(section.departmentId, input.departmentId),
          eq(section.name, input.name)
        ),
      })
      if (existing) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "A section with this name already exists in the department."
        )
      }

      const [row] = await tx
        .insert(section)
        .values({
          id: candidate.id,
          departmentId: input.departmentId,
          name: input.name,
          managerId: input.managerId,
        })
        .returning()
      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create section")
      }

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "SECTION_CREATED",
          resourceType: "section",
          resourceId: row.id,
          newValues: {
            departmentId: row.departmentId,
            name: row.name,
            managerId: row.managerId,
          },
        },
        tx
      )

      const full = await tx.query.section.findFirst({
        where: eq(section.id, row.id),
        with: sectionWith,
      })
      return serializeSection(full!)
    })
  }

  async update(actorId: string, id: string, input: SectionUpdateInput) {
    return await db.transaction(async (tx) => {
      const existing = await tx.query.section.findFirst({
        where: eq(section.id, id),
      })
      if (!existing) {
        apiError(HttpStatus.NOT_FOUND, "Section not found")
      }

      await this.authz.assert(
        actorId,
        "update",
        an("Section", existing),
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
        const dup = await tx.query.section.findFirst({
          columns: { id: true },
          where: and(
            eq(section.departmentId, existing.departmentId),
            eq(section.name, input.name),
            ne(section.id, id)
          ),
        })
        if (dup) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "A section with this name already exists in the department."
          )
        }
      }

      const [row] = await tx
        .update(section)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.managerId !== undefined
            ? { managerId: input.managerId }
            : {}),
        })
        .where(eq(section.id, id))
        .returning()
      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to update section")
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
            action: "SECTION_UPDATED",
            resourceType: "section",
            resourceId: row.id,
            ...changes,
          },
          tx
        )
      }

      const full = await tx.query.section.findFirst({
        where: eq(section.id, row.id),
        with: sectionWith,
      })
      return serializeSection(full!)
    })
  }
}
