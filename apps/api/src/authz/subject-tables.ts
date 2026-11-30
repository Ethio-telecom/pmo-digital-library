import {
  assessment,
  assignment,
  auditLog,
  certificate,
  course,
  department,
  employee,
  enrollment,
  permission,
  role,
  section,
  user,
} from "@et/db"

/** The table behind each permission subject, for SQL conditions and field options. */
export const SUBJECT_TABLES = {
  Employee: employee,
  Department: department,
  Section: section,
  Course: course,
  Enrollment: enrollment,
  Assessment: assessment,
  Assignment: assignment,
  Certificate: certificate,
  User: user,
  Role: role,
  Permission: permission,
  AuditLog: auditLog,
}
