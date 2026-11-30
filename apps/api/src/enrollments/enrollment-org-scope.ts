import type { AuthzService } from "@et/authz"
import { db, department, employee, enrollment, section } from "@et/db"
import { and, eq, exists, inArray, or, type SQL, sql } from "drizzle-orm"

/**
 * Narrows coarse Enrollment read for department and section managers.
 * Admins with manage-all / manage Enrollment skip narrowing.
 * Managers see enrollments for learners in sections they manage directly, or
 * in any section under departments they manage, plus their own. Coarse readers
 * with no managed org unit fail closed to self.
 */
export async function enrollmentOrgScope(
  authz: AuthzService,
  actorId: string,
  conditions: SQL
): Promise<SQL> {
  const ability = await authz.abilityForUser(actorId)
  if (ability.can("manage", "all") || ability.can("manage", "Enrollment")) {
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
    return and(conditions, eq(enrollment.employeeId, actorId))!
  }

  const inManagedOrg = exists(
    db
      .select({ id: sql`1` })
      .from(employee)
      .where(
        and(
          eq(employee.id, enrollment.employeeId),
          inArray(employee.sectionId, [...sectionIds])
        )
      )
  )
  return and(
    conditions,
    or(inManagedOrg, eq(enrollment.employeeId, actorId))!
  )!
}

/**
 * True when the actor manages the employee's section directly, or manages the
 * department that owns that section.
 */
export async function actorManagesEmployee(
  actorId: string,
  employeeId: string
): Promise<boolean> {
  const emp = await db.query.employee.findFirst({
    columns: { sectionId: true },
    where: eq(employee.id, employeeId),
  })
  if (!emp?.sectionId) return false

  const sec = await db.query.section.findFirst({
    columns: { managerId: true, departmentId: true },
    where: eq(section.id, emp.sectionId),
  })
  if (!sec) return false
  if (sec.managerId === actorId) return true

  const dept = await db.query.department.findFirst({
    columns: { managerId: true },
    where: eq(department.id, sec.departmentId),
  })
  return dept?.managerId === actorId
}

/** @deprecated Use enrollmentOrgScope. */
export const enrollmentDepartmentScope = enrollmentOrgScope

/** @deprecated Use actorManagesEmployee. */
export const actorManagesEmployeeDepartment = actorManagesEmployee
