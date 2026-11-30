import { relations, sql } from "drizzle-orm"
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core"
import { user } from "./auth-schema.js"

/**
 * Employee training profile. Shares its primary key with `user` (employee.id =
 * user.id) so learner-scoped authorization conditions can reference it directly,
 * while keeping training data separate from authentication records.
 *
 * `departmentId` FK to `department` is declared in migrations (circular with
 * `department.managerId`); keep column untyped-ref here for TypeScript.
 */
export const employee = pgTable(
  "employee",
  {
    id: text("id")
      .primaryKey()
      .references(() => user.id, { onDelete: "restrict" }),
    employeeNumber: text("employee_number").notNull(),
    departmentId: text("department_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("employee_employee_number_uidx").on(table.employeeNumber),
    index("employee_department_idx").on(table.departmentId),
  ]
)

/**
 * Organizational department. `managerId` points at an employee who may list and
 * act on learners in this department (service-side scope; see Increment 4).
 * Employee FK is migration-declared alongside employee.departmentId.
 */
export const department = pgTable(
  "department",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    managerId: text("manager_id").references(() => employee.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("department_name_uidx").on(table.name)]
)

export const departmentRelations = relations(department, ({ one, many }) => ({
  manager: one(employee, {
    fields: [department.managerId],
    references: [employee.id],
    relationName: "department_manager",
  }),
  employees: many(employee, { relationName: "employee_department" }),
}))

export const employeeRelations = relations(employee, ({ one, many }) => ({
  user: one(user, {
    fields: [employee.id],
    references: [user.id],
  }),
  department: one(department, {
    fields: [employee.departmentId],
    references: [department.id],
    relationName: "employee_department",
  }),
  managedDepartments: many(department, { relationName: "department_manager" }),
  enrollments: many(enrollment),
  certificates: many(certificate),
}))

export const courseStatus = pgEnum("course_status", [
  "draft",
  "published",
  "archived",
])

/**
 * How learners may join a published course. Default `invite_only` preserves
 * admin-direct enrollment. `open` self-enrolls to active; `approval` creates a
 * pending request until a manager/admin decides.
 */
export const enrollmentMode = pgEnum("enrollment_mode", [
  "open",
  "approval",
  "invite_only",
])

/** Classroom/blended arrive in a later increment; the MVP ships online only. */
export const deliveryType = pgEnum("delivery_type", ["online"])

/**
 * An authorable online course. `code` is unique (BR-002); status moves through
 * draft → published → archived and is owned solely by `CourseService`. Once any
 * enrollment exists the course becomes archive-only (structural edits blocked).
 */
export const course = pgTable(
  "course",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    deliveryType: deliveryType("delivery_type").default("online").notNull(),
    status: courseStatus("status").default("draft").notNull(),
    enrollmentMode: enrollmentMode("enrollment_mode")
      .default("invite_only")
      .notNull(),
    capacity: integer("capacity"),
    createdBy: text("created_by").references(() => user.id),
    archivedAt: timestamp("archived_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("course_code_uidx").on(table.code),
    index("course_status_idx").on(table.status, table.createdAt),
  ]
)

/**
 * A course the learner must have completed before enrolling in `courseId`.
 * Self-reference and cycles are rejected in the service.
 */
export const coursePrerequisite = pgTable(
  "course_prerequisite",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => course.id, { onDelete: "cascade" }),
    prerequisiteCourseId: text("prerequisite_course_id")
      .notNull()
      .references(() => course.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("course_prereq_uidx").on(
      table.courseId,
      table.prerequisiteCourseId
    ),
  ]
)

/** An ordered grouping of lessons within a course. */
export const courseModule = pgTable(
  "course_module",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => course.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("course_module_course_position_uidx").on(
      table.courseId,
      table.position
    ),
  ]
)

/**
 * A single text lesson in a module. `isMandatory` drives completion; when
 * `requireSequential` is set all earlier lessons (by module+lesson position)
 * must be complete before this one can be marked complete.
 */
export const lesson = pgTable(
  "lesson",
  {
    id: text("id").primaryKey(),
    moduleId: text("module_id")
      .notNull()
      .references(() => courseModule.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    content: text("content").default("").notNull(),
    isMandatory: boolean("is_mandatory").default(true).notNull(),
    requireSequential: boolean("require_sequential").default(true).notNull(),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("lesson_module_position_uidx").on(
      table.moduleId,
      table.position
    ),
  ]
)

export const courseRelations = relations(course, ({ many }) => ({
  modules: many(courseModule),
  enrollments: many(enrollment),
  prerequisites: many(coursePrerequisite, {
    relationName: "course_prerequisites",
  }),
  requiredBy: many(coursePrerequisite, {
    relationName: "prerequisite_of",
  }),
}))

export const coursePrerequisiteRelations = relations(
  coursePrerequisite,
  ({ one }) => ({
    course: one(course, {
      fields: [coursePrerequisite.courseId],
      references: [course.id],
      relationName: "course_prerequisites",
    }),
    prerequisiteCourse: one(course, {
      fields: [coursePrerequisite.prerequisiteCourseId],
      references: [course.id],
      relationName: "prerequisite_of",
    }),
  })
)

export const courseModuleRelations = relations(
  courseModule,
  ({ one, many }) => ({
    course: one(course, {
      fields: [courseModule.courseId],
      references: [course.id],
    }),
    lessons: many(lesson),
  })
)

export const lessonRelations = relations(lesson, ({ one }) => ({
  module: one(courseModule, {
    fields: [lesson.moduleId],
    references: [courseModule.id],
  }),
}))

export const enrollmentStatus = pgEnum("enrollment_status", [
  "active",
  "completed",
  "pending_approval",
  "rejected",
])

/**
 * A learner's enrollment in a course. The partial unique index permits at most
 * one open row (`active` or `pending_approval`) per (employee, course) (BR-003)
 * while still allowing later history. Status transitions are owned solely by
 * `EnrollmentsService`.
 */
export const enrollment = pgTable(
  "enrollment",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employee.id, { onDelete: "restrict" }),
    courseId: text("course_id")
      .notNull()
      .references(() => course.id, { onDelete: "restrict" }),
    status: enrollmentStatus("status").default("active").notNull(),
    enrolledAt: timestamp("enrolled_at").notNull(),
    completedAt: timestamp("completed_at"),
    decidedAt: timestamp("decided_at"),
    decidedBy: text("decided_by").references(() => user.id),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("enrollment_open_uidx")
      .on(table.employeeId, table.courseId)
      .where(sql`${table.status} IN ('active', 'pending_approval')`),
    index("enrollment_employee_status_idx").on(table.employeeId, table.status),
    index("enrollment_course_status_idx").on(table.courseId, table.status),
    index("enrollment_created_at_idx").on(table.createdAt),
  ]
)

export const enrollmentRelations = relations(enrollment, ({ one, many }) => ({
  employee: one(employee, {
    fields: [enrollment.employeeId],
    references: [employee.id],
  }),
  course: one(course, {
    fields: [enrollment.courseId],
    references: [course.id],
  }),
  progress: many(lessonProgress),
  completion: one(courseCompletionRecord),
  certificate: one(certificate),
}))

/**
 * A learner's completion of one lesson within an enrollment. Timestamped
 * (LRN-003/LRN-008); at most one row per (enrollment, lesson) so a repeat
 * complete is a no-op (CNT-007). Rows are never hard-deleted.
 */
export const lessonProgress = pgTable(
  "lesson_progress",
  {
    id: text("id").primaryKey(),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => lesson.id),
    completedAt: timestamp("completed_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("lesson_progress_enrollment_lesson_uidx").on(
      table.enrollmentId,
      table.lessonId
    ),
  ]
)

export const lessonProgressRelations = relations(lessonProgress, ({ one }) => ({
  enrollment: one(enrollment, {
    fields: [lessonProgress.enrollmentId],
    references: [enrollment.id],
  }),
  lesson: one(lesson, {
    fields: [lessonProgress.lessonId],
    references: [lesson.id],
  }),
}))

/**
 * Evidence that an enrollment met its completion requirements (BR-005/BR-017).
 * Written exactly once per enrollment (UNIQUE) in the same transaction that
 * moves the enrollment to `completed`; retained as immutable history.
 */
export const courseCompletionRecord = pgTable(
  "course_completion_record",
  {
    id: text("id").primaryKey(),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id),
    completedAt: timestamp("completed_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("course_completion_record_enrollment_uidx").on(
      table.enrollmentId
    ),
  ]
)

export const courseCompletionRecordRelations = relations(
  courseCompletionRecord,
  ({ one }) => ({
    enrollment: one(enrollment, {
      fields: [courseCompletionRecord.enrollmentId],
      references: [enrollment.id],
    }),
  })
)

export const certificateStatus = pgEnum("certificate_status", [
  "issued",
  "revoked",
])

/**
 * A credential issued automatically when an enrollment meets its completion
 * requirements (CRT-001/CRT-003/CRT-004). At most one per enrollment (UNIQUE),
 * written in the same transaction that completes the enrollment so a repeat
 * completion never issues a second certificate. `certificateNumber` is a
 * human-readable identifier; `verificationCode` is an opaque, high-entropy key
 * used for public lookup (CRT-006). Issuance is retained as history and cannot
 * be altered by ordinary users (CRT-007/BR-016): there is no delete/update path
 * for ordinary roles. Revocation, PDF export, and templates are deferred.
 */
export const certificate = pgTable(
  "certificate",
  {
    id: text("id").primaryKey(),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employee.id),
    courseId: text("course_id")
      .notNull()
      .references(() => course.id),
    certificateNumber: text("certificate_number").notNull(),
    verificationCode: text("verification_code").notNull(),
    status: certificateStatus("status").default("issued").notNull(),
    issuedAt: timestamp("issued_at").notNull(),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("certificate_enrollment_uidx").on(table.enrollmentId),
    uniqueIndex("certificate_number_uidx").on(table.certificateNumber),
    uniqueIndex("certificate_verification_code_uidx").on(
      table.verificationCode
    ),
    index("certificate_employee_idx").on(table.employeeId),
    index("certificate_issued_at_idx").on(table.issuedAt),
  ]
)

export const certificateRelations = relations(certificate, ({ one }) => ({
  enrollment: one(enrollment, {
    fields: [certificate.enrollmentId],
    references: [enrollment.id],
  }),
  employee: one(employee, {
    fields: [certificate.employeeId],
    references: [employee.id],
  }),
  course: one(course, {
    fields: [certificate.courseId],
    references: [course.id],
  }),
}))
