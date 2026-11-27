import {
  auditLog,
  employee,
  permission,
  project,
  role,
  tag,
  task,
  user,
} from "@et/db"

/** The table behind each permission subject, for SQL conditions and field options. */
export const SUBJECT_TABLES = {
  Project: project,
  Task: task,
  Tag: tag,
  Employee: employee,
  User: user,
  Role: role,
  Permission: permission,
  AuditLog: auditLog,
}
