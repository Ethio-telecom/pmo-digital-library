import type { AuthzService } from "@et/authz"
import { db, department, employee, enrollment } from "@et/db"
import { and, eq, exists, inArray, or, type SQL, sql } from "drizzle-orm"

/**
 * Narrows coarse Enrollment read for department managers.
 * Admins with manage-all / manage Enrollment skip narrowing.
 * Managers see enrollments for learners in departments they manage, plus
 * their own. Coarse readers with no managed department fail closed to self.
 */
export async function enrollmentDepartmentScope(
  authz: AuthzService,
  actorId: string,
  conditions: SQL
): Promise<SQL> {
  const ability = await authz.abilityForUser(actorId)
  if (ability.can("manage", "all") || ability.can("manage", "Enrollment")) {
    return conditions
  }

  const managed = await db.query.department.findMany({
    columns: { id: true },
    where: eq(department.managerId, actorId),
  })

  if (managed.length === 0) {
    return and(conditions, eq(enrollment.employeeId, actorId))!
  }

  const departmentIds = managed.map((row) => row.id)
  const inManagedDept = exists(
    db
      .select({ id: sql`1` })
      .from(employee)
      .where(
        and(
          eq(employee.id, enrollment.employeeId),
          inArray(employee.departmentId, departmentIds)
        )
      )
  )
  return and(
    conditions,
    or(inManagedDept, eq(enrollment.employeeId, actorId))!
  )!
}

/** True when the actor manages the department that owns this employee. */
export async function actorManagesEmployeeDepartment(
  actorId: string,
  employeeId: string
): Promise<boolean> {
  const emp = await db.query.employee.findFirst({
    columns: { departmentId: true },
    where: eq(employee.id, employeeId),
  })
  if (!emp?.departmentId) return false

  const dept = await db.query.department.findFirst({
    columns: { managerId: true },
    where: eq(department.id, emp.departmentId),
  })
  return dept?.managerId === actorId
}
