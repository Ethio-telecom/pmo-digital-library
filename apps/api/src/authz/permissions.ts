import {
  subject as an,
  createMongoAbility,
  type ForcedSubject,
  type MongoAbility,
  type RawRuleOf,
} from "@casl/ability"
import type { ACTIONS, SUBJECTS } from "@et/contracts"
import {
  type Database,
  db,
  permission,
  role,
  rolePermission,
  userRole,
} from "@et/db"
import { eq } from "drizzle-orm"

export type Action = (typeof ACTIONS)[number] | (string & {})
export type Subject = (typeof SUBJECTS)[number]
export type AppSubject = Subject | ForcedSubject<Exclude<Subject, "all">>
export type AppAbility = MongoAbility<[Action, AppSubject]>
export type AppAbilityRule = RawRuleOf<AppAbility>

export const ROLE_ADMIN = "admin"
export const ROLE_LEARNER = "learner"
export const ROLE_MANAGER = "manager"
export const USER_ID_PLACEHOLDER = "${user.id}"

type SeedPermission = {
  id: string
  action: Action
  subject: Subject
  fields?: string[]
  conditions?: Record<string, unknown> | null
  inverted?: boolean
  reason?: string | null
}

type SeedRole = {
  id: string
  key: string
  name: string
  description: string
  permissions: SeedPermission[]
}

function adminPermissions(): SeedPermission[] {
  return [
    {
      id: "perm_admin_manage_all",
      action: "manage",
      subject: "all",
    },
  ]
}

export const SEEDED_ROLES: SeedRole[] = [
  {
    id: "role_admin",
    key: ROLE_ADMIN,
    name: "Admin",
    description: "Full access to every record and action.",
    permissions: adminPermissions(),
  },
  {
    id: "role_learner",
    key: ROLE_LEARNER,
    name: "Learner",
    description: "Can view their own employee profile and training records.",
    permissions: [
      {
        id: "perm_read_employee_self",
        action: "read",
        subject: "Employee",
        conditions: { id: USER_ID_PLACEHOLDER },
      },
      {
        // Published courses only: a draft course is never learner-visible.
        id: "perm_read_course_published",
        action: "read",
        subject: "Course",
        conditions: { status: "published" },
      },
      {
        // Scoped to the learner's own enrollments (employee.id = user.id).
        id: "perm_read_enrollment_self",
        action: "read",
        subject: "Enrollment",
        conditions: { employeeId: USER_ID_PLACEHOLDER },
      },
      {
        // Self-enroll / request: create only for the learner's own employee id.
        id: "perm_create_enrollment_self",
        action: "create",
        subject: "Enrollment",
        conditions: { employeeId: USER_ID_PLACEHOLDER },
      },
      {
        // Lesson completion writes progress on the learner's own enrollment.
        id: "perm_update_enrollment_self",
        action: "update",
        subject: "Enrollment",
        conditions: { employeeId: USER_ID_PLACEHOLDER },
      },
      {
        // The learner can read only their own issued certificates.
        id: "perm_read_certificate_self",
        action: "read",
        subject: "Certificate",
        conditions: { employeeId: USER_ID_PLACEHOLDER },
      },
      {
        id: "perm_read_library_document",
        action: "read",
        subject: "LibraryDocument",
      },
    ],
  },
  {
    id: "role_manager",
    key: ROLE_MANAGER,
    name: "Manager",
    description:
      "Org manager: read departments/sections and employees in managed departments or sections; approve enrollment requests for those learners (scope enforced in services).",
    permissions: [
      {
        id: "perm_manager_read_department",
        action: "read",
        subject: "Department",
      },
      {
        id: "perm_manager_read_section",
        action: "read",
        subject: "Section",
      },
      {
        // Coarse read; employeeOrgScope intersects managed department/section ids
        // (fail-closed to self when the actor manages none).
        id: "perm_manager_read_employee",
        action: "read",
        subject: "Employee",
      },
      {
        // Coarse; enrollmentOrgScope + approve/reject related-data checks.
        id: "perm_manager_read_enrollment",
        action: "read",
        subject: "Enrollment",
      },
      {
        id: "perm_manager_update_enrollment",
        action: "update",
        subject: "Enrollment",
      },
      {
        // Catalog / course titles on pending enrollments.
        id: "perm_manager_read_course_published",
        action: "read",
        subject: "Course",
        conditions: { status: "published" },
      },
    ],
  },
]

export function interpolateConditions(
  conditions: unknown,
  userId: string
): unknown {
  if (typeof conditions === "string") {
    return conditions.replaceAll(USER_ID_PLACEHOLDER, userId)
  }

  if (Array.isArray(conditions)) {
    return conditions.map((item) => interpolateConditions(item, userId))
  }

  if (conditions !== null && typeof conditions === "object") {
    return Object.fromEntries(
      Object.entries(conditions).map(([key, value]) => [
        key,
        interpolateConditions(value, userId),
      ])
    )
  }

  return conditions
}

export function toCaslRule(
  row: {
    action: string
    subject: string
    fields: string[]
    conditions: unknown
    inverted: boolean
    reason: string | null
  },
  userId: string
): AppAbilityRule {
  const conditions = interpolateConditions(row.conditions, userId)

  return {
    action: row.action as Action,
    subject: row.subject as Subject,
    ...(row.fields.length > 0 ? { fields: row.fields } : {}),
    ...(conditions != null
      ? { conditions: conditions as AppAbilityRule["conditions"] }
      : {}),
    ...(row.inverted ? { inverted: true } : {}),
    ...(row.reason ? { reason: row.reason } : {}),
  }
}

export function createAppAbility(rules: AppAbilityRule[]): AppAbility {
  return createMongoAbility<AppAbility>(rules)
}

export async function seedRolesAndPermissions() {
  for (const seeded of SEEDED_ROLES) {
    await db
      .insert(role)
      .values({
        id: seeded.id,
        key: seeded.key,
        name: seeded.name,
        description: seeded.description,
      })
      .onConflictDoUpdate({
        target: role.id,
        set: {
          key: seeded.key,
          name: seeded.name,
          description: seeded.description,
        },
      })

    await db.delete(rolePermission).where(eq(rolePermission.roleId, seeded.id))

    if (seeded.permissions.length === 0) {
      continue
    }

    await db
      .insert(permission)
      .values(
        seeded.permissions.map((item) => ({
          id: item.id,
          action: item.action,
          subject: item.subject,
          fields: item.fields ?? [],
          conditions: item.conditions ?? null,
          inverted: item.inverted ?? false,
          reason: item.reason ?? null,
        }))
      )
      .onConflictDoNothing()
    await db
      .insert(rolePermission)
      .values(
        seeded.permissions.map((item) => ({
          roleId: seeded.id,
          permissionId: item.id,
        }))
      )
      .onConflictDoNothing()
  }
}

export async function assignRoleByKey(userId: string, roleKey: string) {
  const saved = await db.query.role.findFirst({
    columns: { id: true },
    where: (roleTable, { eq: eqOp }) => eqOp(roleTable.key, roleKey),
  })

  if (!saved) {
    throw new Error(`Role not found: ${roleKey}`)
  }

  await db
    .insert(userRole)
    .values({
      userId,
      roleId: saved.id,
    })
    .onConflictDoNothing()
}

export async function loadRulesForUser(
  userId: string,
  client: Pick<Database, "query"> = db
): Promise<AppAbilityRule[]> {
  const assignments = await client.query.userRole.findMany({
    where: (table, { eq: eqOp }) => eqOp(table.userId, userId),
    orderBy: (table, { asc }) => [asc(table.roleId)],
    with: {
      role: {
        with: {
          rolePermissions: {
            with: { permission: true },
            orderBy: (table, { asc }) => [asc(table.permissionId)],
          },
        },
      },
    },
  })

  return assignments.flatMap((assignment) =>
    assignment.role.rolePermissions.map((item) =>
      toCaslRule(item.permission, userId)
    )
  )
}

export async function abilityForUser(userId: string) {
  return createAppAbility(await loadRulesForUser(userId))
}

export { an }
