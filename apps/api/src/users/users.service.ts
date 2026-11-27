import { AuthzService, an } from "@et/authz"
import type { CreateUserInput, UserInput } from "@et/contracts"
import { db, lockRoleAssignments, role, user, userRole } from "@et/db"
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
import { and, eq, type SQL } from "drizzle-orm"
import { auth } from "../auth.js"
import { createAppAbility, loadRulesForUser } from "../authz/permissions.js"
import { type AuditRecorder, InjectAudit } from "../common/audit.port.js"
import { apiError } from "../http/api-error.js"
import {
  assertDelegation,
  ensureRoleManager,
} from "../roles/role-management.js"

const userColumns = {
  id: true,
  name: true,
  email: true,
  image: true,
  createdAt: true,
} as const

const roleColumns = {
  id: true,
  key: true,
  name: true,
  description: true,
} as const

function serializeUser<T extends { userRoles: Array<{ role: unknown }> }>(
  row: T
) {
  const { userRoles, ...userRow } = row

  return {
    ...userRow,
    roles: userRoles.map((assignment) => assignment.role),
  }
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  async list(conditions: SQL) {
    const rows = await db.query.user.findMany({
      where: conditions,
      columns: userColumns,
      with: {
        userRoles: {
          with: {
            role: {
              columns: roleColumns,
            },
          },
        },
      },
      orderBy: (userTable, { asc }) => [asc(userTable.name)],
    })

    return rows.map(serializeUser)
  }

  async listRoles(actorId: string) {
    const ability = createAppAbility(await loadRulesForUser(actorId))
    const roles = await db.query.role.findMany({
      columns: roleColumns,
      orderBy: (table, { asc }) => [asc(table.name)],
    })
    return roles.filter((item) => ability.can("assign", an("Role", item)))
  }

  async create(actorId: string, input: CreateUserInput) {
    const candidate = {
      id: crypto.randomUUID(),
      name: input.name,
      email: input.email,
      roleId: input.roleId,
    }
    await this.authz.assert(
      actorId,
      "create",
      an("User", candidate),
      Object.keys(input)
    )

    const assignedRole = await db.query.role.findFirst({
      columns: roleColumns,
      where: (roleTable, { eq: eqOp }) => eqOp(roleTable.id, input.roleId),
    })

    if (!assignedRole) {
      apiError(HttpStatus.BAD_REQUEST, "Role not found")
    }

    const [existing] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, input.email))
      .limit(1)

    if (existing) {
      apiError(HttpStatus.BAD_REQUEST, "A user with this email already exists.")
    }

    await db.transaction(async (tx) => {
      await lockRoleAssignments(tx)
      await assertDelegation(tx, actorId, "assign", "Role", assignedRole)
    })

    const created = await auth.api.signUpEmail({
      body: {
        name: input.name,
        email: input.email,
        password: input.password,
      },
    })

    try {
      await db.transaction(async (tx) => {
        await lockRoleAssignments(tx)
        const targetRole = await tx.query.role.findFirst({
          where: eq(role.id, assignedRole.id),
        })
        if (!targetRole) apiError(HttpStatus.BAD_REQUEST, "Role not found")
        await assertDelegation(tx, actorId, "assign", "Role", targetRole)
        await tx.delete(userRole).where(eq(userRole.userId, created.user.id))
        await tx.insert(userRole).values({
          userId: created.user.id,
          roleId: assignedRole.id,
        })
        await this.audit?.record(
          {
            actorId,
            actorType: "USER",
            action: "USER_ROLE_ASSIGNED",
            resourceType: "user",
            resourceId: created.user.id,
            newValues: { roleId: assignedRole.id },
          },
          tx
        )
      })
    } catch (error) {
      // Better Auth owns credential creation; compensate if assignment fails.
      await db.delete(user).where(eq(user.id, created.user.id))
      throw error
    }

    return {
      id: created.user.id,
      name: created.user.name,
      email: created.user.email,
      image: created.user.image ?? null,
      createdAt: created.user.createdAt,
      roles: [assignedRole],
    }
  }

  async update(actorId: string, id: string, input: UserInput, conditions: SQL) {
    return await db.transaction(async (tx) => {
      await lockRoleAssignments(tx)
      const [existing] = await tx
        .select()
        .from(user)
        .where(and(conditions, eq(user.id, id)))
        .for("update")

      if (!existing) apiError(HttpStatus.NOT_FOUND, "User not found")

      await this.authz.assert(
        actorId,
        "update",
        an("User", { ...existing, ...input }),
        Object.keys(input)
      )

      const existingAssignments = await tx.query.userRole.findMany({
        where: eq(userRole.userId, id),
        with: { role: true },
      })
      const changingRole =
        input.roleId !== undefined &&
        !(
          existingAssignments.length === 1 &&
          existingAssignments[0]?.roleId === input.roleId
        )
      const assignedRole = changingRole
        ? await tx.query.role.findFirst({
            columns: roleColumns,
            where: eq(role.id, input.roleId!),
          })
        : undefined
      if (changingRole) {
        if (!assignedRole) apiError(HttpStatus.BAD_REQUEST, "Role not found")
        await assertDelegation(tx, actorId, "assign", "Role", assignedRole)
        for (const link of existingAssignments)
          await assertDelegation(tx, actorId, "assign", "Role", link.role)
      }

      const [userRow] = await tx
        .update(user)
        .set({
          name: input.name,
        })
        .where(and(conditions, eq(user.id, id)))
        .returning({
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          createdAt: user.createdAt,
        })

      if (!userRow) apiError(HttpStatus.NOT_FOUND, "User not found")

      if (changingRole && assignedRole) {
        await tx.delete(userRole).where(eq(userRole.userId, id))
        await tx
          .insert(userRole)
          .values({ userId: id, roleId: assignedRole.id })
        await ensureRoleManager(tx)
        await this.audit?.record(
          {
            actorId,
            actorType: "USER",
            action: "USER_ROLE_ASSIGNED",
            resourceType: "user",
            resourceId: id,
            oldValues: {
              roleIds: existingAssignments.map((link) => link.roleId),
            },
            newValues: { roleIds: [assignedRole.id] },
          },
          tx
        )
      }
      return {
        ...userRow,
        roles:
          changingRole && assignedRole
            ? [assignedRole]
            : existingAssignments.map((link) => link.role),
      }
    })
  }
}
