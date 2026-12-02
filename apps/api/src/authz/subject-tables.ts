import {
  assessment,
  assignment,
  auditLog,
  certificate,
  certificateTemplate,
  course,
  department,
  employee,
  enrollment,
  organizationSettings,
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
  CertificateTemplate: certificateTemplate,
  OrganizationSettings: organizationSettings,
  User: user,
  Role: role,
  Permission: permission,
  AuditLog: auditLog,
}
