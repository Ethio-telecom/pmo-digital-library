import {
  auditLog,
  course,
  employee,
  enrollment,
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
  Course: course,
  Enrollment: enrollment,
  User: user,
  Role: role,
  Permission: permission,
  AuditLog: auditLog,
}
