import type { AuthzService } from "@et/authz"
import { db, department, employee } from "@et/db"
import { and, eq, inArray, or, type SQL } from "drizzle-orm"

/**
 * Narrows coarse Employee read for department managers.
 * Admins with manage-all / manage Employee skip narrowing.
 * Actors who manage departments see those rows plus themselves.
 * Coarse readers with no managed department fail closed to self only
 * (learners already CASL-scoped to self stay unchanged).
 */
export async function employeeDepartmentScope(
  authz: AuthzService,
  actorId: string,
  conditions: SQL
): Promise<SQL> {
  const ability = await authz.abilityForUser(actorId)
  if (ability.can("manage", "all") || ability.can("manage", "Employee")) {
    return conditions
  }

  const managed = await db.query.department.findMany({
    columns: { id: true },
    where: eq(department.managerId, actorId),
  })

  if (managed.length === 0) {
    return and(conditions, eq(employee.id, actorId))!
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
