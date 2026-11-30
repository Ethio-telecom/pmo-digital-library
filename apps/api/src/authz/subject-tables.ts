import {
  auditLog,
  certificate,
  course,
  department,
  employee,
  enrollment,
  permission,
  role,
  user,
} from "@et/db"

/** The table behind each permission subject, for SQL conditions and field options. */
export const SUBJECT_TABLES = {
  Employee: employee,
  Department: department,
  Course: course,
  Enrollment: enrollment,
  Certificate: certificate,
  User: user,
  Role: role,
  Permission: permission,
  AuditLog: auditLog,
}
