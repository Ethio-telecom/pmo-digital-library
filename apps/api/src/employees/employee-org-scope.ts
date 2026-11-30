import type { AuthzService } from "@et/authz"
import { db, department, employee, section } from "@et/db"
import { and, eq, inArray, or, type SQL } from "drizzle-orm"

/**
 * Narrows coarse Employee read for department and section managers.
 * Admins with manage-all / manage Employee skip narrowing.
 * Actors who manage departments see employees in those departments' sections
 * (plus themselves). Actors who manage sections see those sections' employees
 * (plus themselves). Coarse readers with no managed org unit fail closed to self.
 */
export async function employeeOrgScope(
  authz: AuthzService,
  actorId: string,
  conditions: SQL
): Promise<SQL> {
  const ability = await authz.abilityForUser(actorId)
  if (ability.can("manage", "all") || ability.can("manage", "Employee")) {
    return conditions
  }

  const [managedDepartments, managedSections] = await Promise.all([
    db.query.department.findMany({
      columns: { id: true },
      where: eq(department.managerId, actorId),
    }),
    db.query.section.findMany({
      columns: { id: true },
      where: eq(section.managerId, actorId),
    }),
  ])

  const sectionIds = new Set(managedSections.map((row) => row.id))
  if (managedDepartments.length > 0) {
    const deptSections = await db.query.section.findMany({
      columns: { id: true },
      where: inArray(
        section.departmentId,
        managedDepartments.map((row) => row.id)
      ),
    })
    for (const row of deptSections) sectionIds.add(row.id)
  }

  if (sectionIds.size === 0) {
    return and(conditions, eq(employee.id, actorId))!
  }

  const orgScope = or(
    inArray(employee.sectionId, [...sectionIds]),
    eq(employee.id, actorId)
  )!
  return and(conditions, orgScope)!
}

/** @deprecated Use employeeOrgScope. */
export const employeeDepartmentScope = employeeOrgScope
