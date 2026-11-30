import { relations, sql } from "drizzle-orm"
import {
  bigint,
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
 * `sectionId` FK to `section` is declared in migrations (circular with
 * `section.managerId`); keep column untyped-ref here for TypeScript.
 * Department is inferred via the section.
 */
export const employee = pgTable(
  "employee",
  {
    id: text("id")
      .primaryKey()
      .references(() => user.id, { onDelete: "restrict" }),
    employeeNumber: text("employee_number").notNull(),
    sectionId: text("section_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("employee_employee_number_uidx").on(table.employeeNumber),
    index("employee_section_idx").on(table.sectionId),
  ]
)

/**
 * Organizational department. `managerId` points at an employee who may list and
 * act on learners in any section of this department (service-side scope).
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

/**
 * Section under a department. Employees belong to a section; department managers
 * and section managers both scope via service-side checks (Increment 4 S1b).
 */
export const section = pgTable(
  "section",
  {
    id: text("id").primaryKey(),
    departmentId: text("department_id")
      .notNull()
      .references(() => department.id, { onDelete: "cascade" }),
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
  (table) => [
    uniqueIndex("section_department_name_uidx").on(
      table.departmentId,
      table.name
    ),
    index("section_department_idx").on(table.departmentId),
  ]
)

export const departmentRelations = relations(department, ({ one, many }) => ({
  manager: one(employee, {
    fields: [department.managerId],
    references: [employee.id],
    relationName: "department_manager",
  }),
  sections: many(section, { relationName: "section_department" }),
}))

export const sectionRelations = relations(section, ({ one, many }) => ({
  department: one(department, {
    fields: [section.departmentId],
    references: [department.id],
    relationName: "section_department",
  }),
  manager: one(employee, {
    fields: [section.managerId],
    references: [employee.id],
    relationName: "section_manager",
  }),
  employees: many(employee, { relationName: "employee_section" }),
}))

export const employeeRelations = relations(employee, ({ one, many }) => ({
  user: one(user, {
    fields: [employee.id],
    references: [user.id],
  }),
  section: one(section, {
    fields: [employee.sectionId],
    references: [section.id],
    relationName: "employee_section",
  }),
  managedDepartments: many(department, { relationName: "department_manager" }),
  managedSections: many(section, { relationName: "section_manager" }),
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
  assessments: many(assessment),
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

export const lessonRelations = relations(lesson, ({ one, many }) => ({
  module: one(courseModule, {
    fields: [lesson.moduleId],
    references: [courseModule.id],
  }),
  assessments: many(assessment),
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
  assessmentAttempts: many(assessmentAttempt),
  assignmentSubmissions: many(assignmentSubmission),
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
 * used for public lookup (CRT-006). `pdfObjectKey` holds the generated PDF in
 * object storage (S5). Issuance is retained as history and cannot be altered by
 * ordinary users (CRT-007/BR-016): there is no delete/update path for ordinary
 * roles. Revocation and expiry remain deferred.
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
    pdfObjectKey: text("pdf_object_key"),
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

/**
 * Organization-level certificate template (singleton `id = 'default'`). Used
 * when rendering newly issued certificate PDFs (CAP-15 / S5).
 */
export const certificateTemplate = pgTable("certificate_template", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  issuerName: text("issuer_name").notNull(),
  logoObjectKey: text("logo_object_key"),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
})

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

export const questionType = pgEnum("question_type", [
  "multiple_choice",
  "true_false",
  "short_answer",
  "essay",
])

export const attemptStatus = pgEnum("attempt_status", [
  "in_progress",
  "submitted",
  "pending_manual_grading",
  "graded",
  "released",
])

/**
 * A course-level assessment (optional lesson anchor for player placement).
 * `requiredForCompletion` gates enrollment completion after a released pass.
 * Question content locks once any attempt exists.
 */
export const assessment = pgTable(
  "assessment",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => course.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").references(() => lesson.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    passingScorePercent: integer("passing_score_percent").default(70).notNull(),
    maxAttempts: integer("max_attempts"),
    timeLimitSeconds: integer("time_limit_seconds"),
    availableFrom: timestamp("available_from"),
    availableUntil: timestamp("available_until"),
    requiredForCompletion: boolean("required_for_completion")
      .default(false)
      .notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("assessment_course_idx").on(table.courseId)]
)

export const assessmentQuestion = pgTable(
  "assessment_question",
  {
    id: text("id").primaryKey(),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    type: questionType("type").notNull(),
    prompt: text("prompt").notNull(),
    position: integer("position").notNull(),
    marks: integer("marks").default(1).notNull(),
    correctOptionId: text("correct_option_id"),
    correctBoolean: boolean("correct_boolean"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("assessment_question_position_uidx").on(
      table.assessmentId,
      table.position
    ),
  ]
)

export const assessmentQuestionOption = pgTable(
  "assessment_question_option",
  {
    id: text("id").primaryKey(),
    questionId: text("question_id")
      .notNull()
      .references(() => assessmentQuestion.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    uniqueIndex("assessment_question_option_position_uidx").on(
      table.questionId,
      table.position
    ),
  ]
)

/**
 * One learner attempt at an assessment (BR-015). Many attempts per enrollment;
 * status owned solely by AssessmentsService.
 */
export const assessmentAttempt = pgTable(
  "assessment_attempt",
  {
    id: text("id").primaryKey(),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "restrict" }),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id, { onDelete: "cascade" }),
    status: attemptStatus("status").default("in_progress").notNull(),
    scorePercent: integer("score_percent"),
    passed: boolean("passed"),
    startedAt: timestamp("started_at").notNull(),
    submittedAt: timestamp("submitted_at"),
    gradedAt: timestamp("graded_at"),
    releasedAt: timestamp("released_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("assessment_attempt_enrollment_idx").on(
      table.enrollmentId,
      table.assessmentId
    ),
    index("assessment_attempt_assessment_idx").on(
      table.assessmentId,
      table.startedAt
    ),
  ]
)

export const assessmentAnswer = pgTable(
  "assessment_answer",
  {
    id: text("id").primaryKey(),
    attemptId: text("attempt_id")
      .notNull()
      .references(() => assessmentAttempt.id, { onDelete: "cascade" }),
    questionId: text("question_id")
      .notNull()
      .references(() => assessmentQuestion.id, { onDelete: "restrict" }),
    selectedOptionId: text("selected_option_id"),
    booleanAnswer: boolean("boolean_answer"),
    textAnswer: text("text_answer"),
    marksAwarded: integer("marks_awarded"),
    feedback: text("feedback"),
  },
  (table) => [
    uniqueIndex("assessment_answer_attempt_question_uidx").on(
      table.attemptId,
      table.questionId
    ),
  ]
)

export const assessmentRelations = relations(assessment, ({ one, many }) => ({
  course: one(course, {
    fields: [assessment.courseId],
    references: [course.id],
  }),
  lesson: one(lesson, {
    fields: [assessment.lessonId],
    references: [lesson.id],
  }),
  questions: many(assessmentQuestion),
  attempts: many(assessmentAttempt),
}))

export const assessmentQuestionRelations = relations(
  assessmentQuestion,
  ({ one, many }) => ({
    assessment: one(assessment, {
      fields: [assessmentQuestion.assessmentId],
      references: [assessment.id],
    }),
    options: many(assessmentQuestionOption),
  })
)

export const assessmentQuestionOptionRelations = relations(
  assessmentQuestionOption,
  ({ one }) => ({
    question: one(assessmentQuestion, {
      fields: [assessmentQuestionOption.questionId],
      references: [assessmentQuestion.id],
    }),
  })
)

export const assessmentAttemptRelations = relations(
  assessmentAttempt,
  ({ one, many }) => ({
    assessment: one(assessment, {
      fields: [assessmentAttempt.assessmentId],
      references: [assessment.id],
    }),
    enrollment: one(enrollment, {
      fields: [assessmentAttempt.enrollmentId],
      references: [enrollment.id],
    }),
    answers: many(assessmentAnswer),
  })
)

export const assessmentAnswerRelations = relations(
  assessmentAnswer,
  ({ one }) => ({
    attempt: one(assessmentAttempt, {
      fields: [assessmentAnswer.attemptId],
      references: [assessmentAttempt.id],
    }),
    question: one(assessmentQuestion, {
      fields: [assessmentAnswer.questionId],
      references: [assessmentQuestion.id],
    }),
  })
)

export const submissionStatus = pgEnum("submission_status", [
  "submitted",
  "graded",
])

/**
 * Course assignment. `requiredForCompletion` gates enrollment completion once a
 * graded submission exists (OD-6: any score). File uploads reuse StoragePort;
 * null `acceptMimeTypes` means the org media allowlist.
 */
export const assignment = pgTable(
  "assignment",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => course.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    instructions: text("instructions").default("").notNull(),
    deadlineAt: timestamp("deadline_at").notNull(),
    maxMarks: integer("max_marks").default(100).notNull(),
    allowLate: boolean("allow_late").default(false).notNull(),
    acceptMimeTypes: text("accept_mime_types").array(),
    maxFileBytes: integer("max_file_bytes"),
    requiredForCompletion: boolean("required_for_completion")
      .default(false)
      .notNull(),
    reminderHoursBefore: integer("reminder_hours_before"),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("assignment_course_idx").on(table.courseId)]
)

/**
 * One current submission per (assignment, enrollment). Updates before deadline
 * (or when allowLate) overwrite content while status is `submitted`; grading
 * locks the row. Status owned solely by AssignmentsService.
 */
export const assignmentSubmission = pgTable(
  "assignment_submission",
  {
    id: text("id").primaryKey(),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignment.id, { onDelete: "restrict" }),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id, { onDelete: "cascade" }),
    status: submissionStatus("status").default("submitted").notNull(),
    textAnswer: text("text_answer"),
    objectKey: text("object_key"),
    mimeType: text("mime_type"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    submittedAt: timestamp("submitted_at").notNull(),
    gradeMarks: integer("grade_marks"),
    feedback: text("feedback"),
    gradedAt: timestamp("graded_at"),
    gradedBy: text("graded_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("assignment_submission_uidx").on(
      table.assignmentId,
      table.enrollmentId
    ),
    index("assignment_submission_enrollment_idx").on(
      table.enrollmentId,
      table.assignmentId
    ),
  ]
)

export const assignmentRelations = relations(assignment, ({ one, many }) => ({
  course: one(course, {
    fields: [assignment.courseId],
    references: [course.id],
  }),
  submissions: many(assignmentSubmission),
}))

export const assignmentSubmissionRelations = relations(
  assignmentSubmission,
  ({ one }) => ({
    assignment: one(assignment, {
      fields: [assignmentSubmission.assignmentId],
      references: [assignment.id],
    }),
    enrollment: one(enrollment, {
      fields: [assignmentSubmission.enrollmentId],
      references: [enrollment.id],
    }),
  })
)
