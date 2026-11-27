import {
  auditLog,
  permission,
  project,
  role,
  session,
  tag,
  task,
  user,
} from "@et/db"
import type { OpenAPIObject, SchemaObject } from "@nestjs/swagger"
import { getTableColumns } from "drizzle-orm"

type Column = {
  dataType: string
  columnType: string
  notNull: boolean
  enumValues?: readonly string[]
  baseColumn?: Column
}

function columnSchema(column: Column): SchemaObject {
  let schema: SchemaObject
  if (column.dataType === "array") {
    schema = { type: "array", items: columnSchema(column.baseColumn!) }
  } else if (column.dataType === "date") {
    schema = { type: "string", format: "date-time" }
  } else if (column.columnType === "PgDateString") {
    schema = { type: "string", format: "date" }
  } else if (column.dataType === "json") {
    schema = { type: "object", additionalProperties: true }
  } else {
    schema = { type: column.dataType as "string" | "number" | "boolean" }
  }
  if (column.enumValues?.length) schema.enum = [...column.enumValues]
  if (!column.notNull) schema.nullable = true
  return schema
}

function tableSchema(
  table: Parameters<typeof getTableColumns>[0],
  fields?: string[]
): SchemaObject {
  const properties: Record<string, SchemaObject> = {}
  const required: string[] = []
  for (const [name, rawColumn] of Object.entries(getTableColumns(table))) {
    if (fields && !fields.includes(name)) continue
    const column = rawColumn as Column
    properties[name] = columnSchema(column)
    required.push(name)
  }
  return { type: "object", properties, required }
}

const array = (items: SchemaObject): SchemaObject => ({ type: "array", items })
const object = (properties: Record<string, SchemaObject>): SchemaObject => ({
  type: "object",
  properties,
  required: Object.keys(properties),
})
const page = (items: SchemaObject): SchemaObject =>
  object({ items: array(items), total: { type: "integer" } })
const ok = object({ ok: { type: "boolean", enum: [true] } })
const error = object({ error: { type: "string" } })
const shortRole = tableSchema(role, ["id", "key", "name", "description"])
const shortUser = tableSchema(user, [
  "id",
  "name",
  "email",
  "image",
  "createdAt",
])
const tagRecord = tableSchema(tag)
const projectRecord = object({
  ...tableSchema(project).properties,
  tags: array(tagRecord),
})
const taskRecord = object({
  ...tableSchema(task).properties,
  project: { ...tableSchema(project, ["id", "name"]), nullable: true },
  assignee: { ...tableSchema(user, ["id", "name", "email"]), nullable: true },
})
const permissionRecord = tableSchema(permission)
const roleRecord = object({
  ...tableSchema(role).properties,
  permissions: array(permissionRecord),
  userCount: { type: "integer" },
  isSystem: { type: "boolean" },
})
const userRecord = object({ ...shortUser.properties, roles: array(shortRole) })
const permissionListRecord = object({
  ...permissionRecord.properties,
  roleCount: { type: "integer" },
})
const count = { type: "integer" } as const
const dashboard = object({
  stats: object(
    Object.fromEntries(
      [
        "projectCount",
        "projectsThisMonth",
        "taggedProjectCount",
        "taskCount",
        "openTaskCount",
        "todoCount",
        "inProgressCount",
        "doneCount",
        "highPriorityOpenCount",
        "overdueCount",
        "completionPercent",
      ].map((name) => [name, count])
    )
  ),
  daily: array(
    object({
      date: { type: "string", format: "date" },
      projects: count,
      tasks: count,
    })
  ),
  priorities: array(
    object({
      priority: { type: "string", enum: ["low", "medium", "high"] },
      count,
    })
  ),
  assignees: array(
    object({ assignee: { type: "string" }, onSchedule: count, overdue: count })
  ),
})

export function documentResponses(document: OpenAPIObject) {
  const responses: Record<string, Record<string, SchemaObject>> = {
    abilities: {
      get: object({
        rules: array({
          type: "object",
          properties: {
            action: { oneOf: [{ type: "string" }, array({ type: "string" })] },
            subject: { oneOf: [{ type: "string" }, array({ type: "string" })] },
            conditions: { type: "object", additionalProperties: true },
            fields: array({ type: "string" }),
            inverted: { type: "boolean" },
            reason: { type: "string" },
          },
          required: ["action", "subject"],
        }),
      }),
    },
    "audit-logs": {
      get: page(
        object({
          ...tableSchema(auditLog).properties,
          actorName: { type: "string", nullable: true },
          actorEmail: { type: "string", nullable: true },
          status: { type: "string", enum: ["success", "failed"] },
        })
      ),
    },
    dashboard: { get: dashboard },
    projects: { get: page(projectRecord), post: projectRecord },
    roles: { get: array(roleRecord), post: roleRecord },
    permissions: { get: array(permissionListRecord), post: permissionRecord },
    tags: { get: array(tagRecord), post: tagRecord },
    tasks: { get: array(taskRecord), post: taskRecord },
    users: { get: array(userRecord), post: userRecord },
  }

  for (const [path, methods] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(methods ?? {})) {
      if (
        !operation ||
        typeof operation !== "object" ||
        !("responses" in operation)
      )
        continue
      if (path === "/health") {
        operation.responses["200"] = {
          description: "Healthy",
          content: { "application/json": { schema: ok } },
        }
        continue
      }
      if (path === "/metrics") {
        operation.responses["200"] = {
          description: "Prometheus metrics",
          content: { "text/plain": { schema: { type: "string" } } },
        }
        continue
      }

      const [, , , resource, detail] = path.split("/")
      let schema = responses[resource ?? ""]?.[method]
      if (detail === "{id}") {
        schema =
          method === "delete"
            ? ok
            : {
                projects: projectRecord,
                roles: roleRecord,
                permissions: permissionRecord,
                tags: tagRecord,
                tasks: taskRecord,
                users: userRecord,
              }[resource ?? ""]
      } else if (resource === "users" && detail === "me") {
        schema = object({
          user: tableSchema(user),
          session: tableSchema(session),
        })
      } else if (resource === "users" && detail === "roles") {
        schema = array(shortRole)
      } else if (resource === "permissions" && detail === "options") {
        schema = array(
          object({
            subject: { type: "string" },
            fields: array(
              object({
                name: { type: "string" },
                type: { type: "string" },
                values: array({ type: "string" }),
              })
            ),
          })
        )
      }
      if (schema) {
        const status = method === "post" ? "201" : "200"
        operation.responses[status] = {
          description: "Successful response",
          content: { "application/json": { schema } },
        }
      }
      const failed = (status: string, description: string) => {
        operation.responses[status] = {
          description,
          content: { "application/json": { schema: error } },
        }
      }
      failed("401", "Authentication required")
      failed("403", "Insufficient permission")
      if (
        method === "post" ||
        method === "patch" ||
        method === "delete" ||
        operation.parameters?.some(
          (parameter: { in?: string }) => parameter.in === "query"
        )
      ) {
        failed("400", "Invalid request")
      }
      if (detail === "{id}") failed("404", "Record not found")
    }
  }
}
