import { z } from "zod"

export const idSchema = z.string().trim().min(1)

export const LIST_FILTER_OPERATORS = [
  "equals",
  "contains",
  "notContains",
  "startsWith",
  "before",
  "after",
] as const
export type ListFilterOperator = (typeof LIST_FILTER_OPERATORS)[number]
const DATE_OPERATORS: readonly ListFilterOperator[] = [
  "equals",
  "before",
  "after",
]
const isoDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value

/** `field:direction` → `{ field, direction }`, falling back to the default sort. */
function listSortSchema<const S extends readonly [string, ...string[]]>(
  fields: S,
  fallback: S[number]
) {
  const field = z.enum(fields).catch(fallback)
  const direction = z.enum(["asc", "desc"]).catch("desc")
  return z
    .string()
    .optional()
    .transform((value): { field: S[number]; direction: "asc" | "desc" } => {
      const raw = (value ?? "").trim()
      if (!raw) return { field: fallback, direction: "desc" }
      const [name, dir = "asc"] = raw.split(":")
      return {
        field: field.parse(name) as S[number],
        direction: direction.parse(dir),
      }
    })
}

/** Repeated `filter=field:operator:value` tokens; rules combine with AND. */
function listFiltersSchema<const F extends readonly [string, ...string[]]>(
  fields: F,
  dateFields: readonly F[number][]
) {
  const rule = z
    .object({
      field: z.enum(fields),
      operator: z.enum(LIST_FILTER_OPERATORS),
      value: z.string().trim().min(1).max(255),
    })
    .refine(
      ({ field, operator, value }) =>
        dateFields.includes(field)
          ? DATE_OPERATORS.includes(operator) && isoDate(value)
          : !["before", "after"].includes(operator),
      "Invalid filter for field."
    )
  return z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((value) =>
      value === undefined ? [] : Array.isArray(value) ? value : [value]
    )
    .pipe(z.array(z.string().max(300)).max(10))
    .transform((tokens) =>
      tokens.map((token) => {
        const first = token.indexOf(":")
        const second = token.indexOf(":", first + 1)
        return {
          field: token.slice(0, first),
          operator: token.slice(first + 1, second),
          value: token.slice(second + 1),
        }
      })
    )
    .pipe(z.array(rule))
}

/** Server-paginated list query: page, perPage, search, filter rules, and sort. */
function listQuerySchema<
  const F extends readonly [string, ...string[]],
  const S extends readonly [string, ...string[]],
>(options: {
  filterFields: F
  dateFields: readonly F[number][]
  sortFields: S
  defaultSort: S[number]
}) {
  return pageQuerySchema.extend({
    search: z
      .string()
      .max(255)
      .optional()
      .transform((value) => (value ?? "").trim()),
    filter: listFiltersSchema(options.filterFields, options.dateFields),
    sort: listSortSchema(options.sortFields, options.defaultSort),
  })
}

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
})
export type PageQuery = z.output<typeof pageQuerySchema>

const emptyToNull = z
  .string()
  .nullable()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim() ?? ""
    return trimmed ? trimmed : null
  })

/** Optional FK: empty/absent → null; non-empty must be a non-blank id. */
const optionalIdSchema = emptyToNull

/**
 * Patch FK: omitted key stays undefined; null/empty clears; non-empty must be
 * a non-blank id. Do not use emptyToNull here — its transform turns absent into
 * null and would clear FKs on partial updates.
 */
const patchOptionalIdSchema = z
  .union([idSchema, z.null(), z.literal("").transform(() => null)])
  .optional()

export const employeeInputSchema = z.object({
  employeeNumber: z
    .string()
    .trim()
    .min(1, "Employee number is required.")
    .max(40, "Employee number must be at most 40 characters."),
  userId: idSchema,
  sectionId: optionalIdSchema,
})
export type EmployeeInput = z.output<typeof employeeInputSchema>

export const employeeUpdateInputSchema = z.object({
  employeeNumber: z
    .string()
    .trim()
    .min(1, "Employee number is required.")
    .max(40, "Employee number must be at most 40 characters.")
    .optional(),
  sectionId: patchOptionalIdSchema,
})
export type EmployeeUpdateInput = z.output<typeof employeeUpdateInputSchema>

export const departmentInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Department name is required.")
    .max(120, "Department name must be at most 120 characters."),
  managerId: optionalIdSchema,
})
export type DepartmentInput = z.output<typeof departmentInputSchema>

export const departmentUpdateInputSchema = departmentInputSchema.partial()
export type DepartmentUpdateInput = z.output<typeof departmentUpdateInputSchema>

export const sectionInputSchema = z.object({
  departmentId: idSchema,
  name: z
    .string()
    .trim()
    .min(1, "Section name is required.")
    .max(120, "Section name must be at most 120 characters."),
  managerId: optionalIdSchema,
})
export type SectionInput = z.output<typeof sectionInputSchema>

export const sectionUpdateInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Section name is required.")
    .max(120, "Section name must be at most 120 characters.")
    .optional(),
  managerId: patchOptionalIdSchema,
})
export type SectionUpdateInput = z.output<typeof sectionUpdateInputSchema>

export const COURSE_STATUSES = ["draft", "published", "archived"] as const
export const COURSE_STATUS_LABELS = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
} as const satisfies Record<(typeof COURSE_STATUSES)[number], string>
export const DELIVERY_TYPES = ["online"] as const
export const DELIVERY_TYPE_LABELS = {
  online: "Online",
} as const satisfies Record<(typeof DELIVERY_TYPES)[number], string>

const courseCapacity = z
  .union([z.number().int().min(1, "Capacity must be at least 1."), z.null()])
  .default(null)

export const ENROLLMENT_MODES = ["open", "approval", "invite_only"] as const
export const ENROLLMENT_MODE_LABELS = {
  open: "Open (self-enroll)",
  approval: "Requires approval",
  invite_only: "Invite only",
} as const satisfies Record<(typeof ENROLLMENT_MODES)[number], string>

export const courseInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Course code is required.")
    .max(40, "Course code must be at most 40 characters."),
  title: z
    .string()
    .trim()
    .min(1, "Title is required.")
    .max(120, "Title must be at most 120 characters."),
  description: emptyToNull.pipe(z.string().max(2000).nullable()),
  capacity: courseCapacity,
  enrollmentMode: z.enum(ENROLLMENT_MODES).default("invite_only"),
})
export type CourseInput = z.output<typeof courseInputSchema>

export const courseUpdateInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title is required.")
    .max(120, "Title must be at most 120 characters."),
  description: emptyToNull.pipe(z.string().max(2000).nullable()),
  capacity: courseCapacity,
  enrollmentMode: z.enum(ENROLLMENT_MODES).optional(),
})
export type CourseUpdateInput = z.output<typeof courseUpdateInputSchema>

export const coursePrerequisitesInputSchema = z.object({
  prerequisiteCourseIds: z
    .array(idSchema)
    .max(32)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Each prerequisite course may be listed only once."
    ),
})
export type CoursePrerequisitesInput = z.output<
  typeof coursePrerequisitesInputSchema
>

export const courseModuleInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Module title is required.")
    .max(120, "Module title must be at most 120 characters."),
})
export type CourseModuleInput = z.output<typeof courseModuleInputSchema>

export const courseModuleUpdateInputSchema = courseModuleInputSchema.extend({
  position: z.number().int().min(1),
})
export type CourseModuleUpdateInput = z.output<
  typeof courseModuleUpdateInputSchema
>

export const lessonInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Lesson title is required.")
    .max(120, "Lesson title must be at most 120 characters."),
  content: z.string().max(20000).default(""),
  isMandatory: z.boolean().default(true),
  requireSequential: z.boolean().default(true),
})
export type LessonInput = z.output<typeof lessonInputSchema>

export const lessonUpdateInputSchema = lessonInputSchema.extend({
  position: z.number().int().min(1),
})
export type LessonUpdateInput = z.output<typeof lessonUpdateInputSchema>

export const MEDIA_KINDS = ["document", "audio", "image"] as const
export type MediaKind = (typeof MEDIA_KINDS)[number]
export const MEDIA_KIND_LABELS = {
  document: "Document",
  audio: "Audio",
  image: "Image",
} as const satisfies Record<MediaKind, string>

/** Allowlisted MIME types per media kind. Video types are added in a later slice. */
export const MEDIA_ALLOWED_MIME: Record<MediaKind, readonly string[]> = {
  document: [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
  audio: ["audio/mpeg", "audio/mp4", "audio/wav", "audio/x-wav"],
  image: ["image/png", "image/jpeg", "image/webp"],
}

/** Max bytes for a document/audio/image upload. */
export const MEDIA_MAX_BYTES = 100 * 1024 * 1024

/** The media kind for an allowlisted content type, or null when unsupported. */
export function mediaKindForMime(contentType: string): MediaKind | null {
  const normalized = contentType.trim().toLowerCase()
  for (const kind of MEDIA_KINDS) {
    if (MEDIA_ALLOWED_MIME[kind].includes(normalized)) return kind
  }
  return null
}

/** Allowlisted MIME types for an attached lesson video (progressive sources). */
export const VIDEO_ALLOWED_MIME = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
] as const

/** Max bytes for a lesson video upload (larger than other materials). */
export const VIDEO_MAX_BYTES = 2 * 1024 * 1024 * 1024

/** Allowlisted MIME type for subtitle/caption track uploads. */
export const CAPTION_ALLOWED_MIME = ["text/vtt"] as const
export const CAPTION_MAX_BYTES = 2 * 1024 * 1024

export const VIDEO_COMPLETION_THRESHOLD_DEFAULT = 90
export const VIDEO_COMPLETION_THRESHOLD_MIN = 1
export const VIDEO_COMPLETION_THRESHOLD_MAX = 100

/**
 * Learner playback update. `positionSeconds` is the last watched position;
 * `durationSeconds` is the media duration the client measured. The API computes
 * watched percent against the video's recorded duration (falling back to the
 * client value), persists it, and completes the video lesson at the threshold.
 */
export const videoProgressInputSchema = z.object({
  positionSeconds: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60),
  durationSeconds: z
    .number()
    .int()
    .positive()
    .max(24 * 60 * 60)
    .optional(),
})
export type VideoProgressInput = z.output<typeof videoProgressInputSchema>

/** True when the content type is an allowlisted video source. */
export function isAllowedVideoMime(contentType: string): boolean {
  return VIDEO_ALLOWED_MIME.includes(
    contentType.trim().toLowerCase() as (typeof VIDEO_ALLOWED_MIME)[number]
  )
}

export const MEDIA_UPLOAD_PURPOSES = ["resource", "video"] as const

/**
 * Upload-URL request. `resource` uploads must name a material `kind`; `video`
 * uploads supply the video MIME `contentType` and carry no `kind`.
 */
export const mediaUploadUrlInputSchema = z
  .object({
    purpose: z.enum(MEDIA_UPLOAD_PURPOSES),
    kind: z.enum(MEDIA_KINDS).optional(),
    filename: z.string().trim().min(1).max(255),
    contentType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().positive(),
  })
  .refine((value) => value.purpose !== "resource" || value.kind !== undefined, {
    message: "A material kind is required.",
    path: ["kind"],
  })
export type MediaUploadUrlInput = z.output<typeof mediaUploadUrlInputSchema>

export const videoCreateInputSchema = z.object({
  objectKey: z.string().trim().min(1).max(512),
  durationSeconds: z
    .number()
    .int()
    .positive()
    .max(24 * 60 * 60)
    .optional(),
  completionThresholdPercent: z
    .number()
    .int()
    .min(VIDEO_COMPLETION_THRESHOLD_MIN)
    .max(VIDEO_COMPLETION_THRESHOLD_MAX)
    .default(VIDEO_COMPLETION_THRESHOLD_DEFAULT),
})
export type VideoCreateInput = z.output<typeof videoCreateInputSchema>

export const captionUploadUrlInputSchema = z.object({
  language: z
    .string()
    .trim()
    .min(2, "Language is required.")
    .max(20)
    .regex(
      /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/,
      "Use a language tag like 'en'."
    ),
  label: z.string().trim().min(1, "Label is required.").max(80),
  filename: z.string().trim().min(1).max(255),
  sizeBytes: z.number().int().positive(),
})
export type CaptionUploadUrlInput = z.output<typeof captionUploadUrlInputSchema>

export const captionCreateInputSchema = z.object({
  objectKey: z.string().trim().min(1).max(512),
  language: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(
      /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/,
      "Use a language tag like 'en'."
    ),
  label: z.string().trim().min(1, "Label is required.").max(80),
})
export type CaptionCreateInput = z.output<typeof captionCreateInputSchema>

export const renditionUploadUrlInputSchema = z.object({
  label: z.string().trim().min(1, "Label is required.").max(40),
  heightPx: z.number().int().positive().max(10000),
  filename: z.string().trim().min(1).max(255),
  sizeBytes: z.number().int().positive(),
})
export type RenditionUploadUrlInput = z.output<
  typeof renditionUploadUrlInputSchema
>

export const renditionCreateInputSchema = z.object({
  objectKey: z.string().trim().min(1).max(512),
  label: z.string().trim().min(1, "Label is required.").max(40),
  heightPx: z.number().int().positive().max(10000),
})
export type RenditionCreateInput = z.output<typeof renditionCreateInputSchema>

export const resourceCreateInputSchema = z.object({
  objectKey: z.string().trim().min(1).max(512),
  kind: z.enum(MEDIA_KINDS),
  title: z.string().trim().min(1, "Title is required.").max(200),
  downloadAllowed: z.boolean().default(true),
})
export type ResourceCreateInput = z.output<typeof resourceCreateInputSchema>

export const resourceUpdateInputSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  downloadAllowed: z.boolean().optional(),
})
export type ResourceUpdateInput = z.output<typeof resourceUpdateInputSchema>

export const LIBRARY_DOCUMENT_MAX_BYTES = MEDIA_MAX_BYTES
export const LIBRARY_ALLOWED_MIME = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
] as const

export const libraryDocumentAccessInputSchema = z.object({
  scope: z.enum(["all", "department", "section", "employee"]),
  canView: z.boolean().default(true),
  canDownload: z.boolean().default(true),
  departmentIds: z.array(idSchema).max(100).default([]),
  sectionIds: z.array(idSchema).max(100).default([]),
  employeeIds: z.array(idSchema).max(100).default([]),
})
export type LibraryDocumentAccessInput = z.output<
  typeof libraryDocumentAccessInputSchema
>

export const libraryCategoryInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullable().optional(),
  parentId: z.string().trim().min(1).max(100).nullable().optional(),
  status: z.enum(["active", "archived"]).default("active"),
})
export type LibraryCategoryInput = z.output<typeof libraryCategoryInputSchema>
export const libraryCategoryUpdateInputSchema =
  libraryCategoryInputSchema.partial()
export type LibraryCategoryUpdateInput = z.output<
  typeof libraryCategoryUpdateInputSchema
>

export const libraryDocumentUploadUrlInputSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentType: z.enum(LIBRARY_ALLOWED_MIME),
  sizeBytes: z.number().int().min(1).max(LIBRARY_DOCUMENT_MAX_BYTES),
})
export type LibraryDocumentUploadUrlInput = z.output<
  typeof libraryDocumentUploadUrlInputSchema
>

export const libraryDocumentInputSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(3000).nullable().optional(),
  categoryId: z.string().trim().min(1).max(100),
  subcategoryId: z.string().trim().min(1).max(100).nullable().optional(),
  author: z.string().trim().max(200).nullable().optional(),
  issuingDepartmentId: z.string().trim().min(1).max(100).nullable().optional(),
  publicationDate: z.string().datetime({ offset: true }).nullable().optional(),
  language: z.string().trim().min(1).max(50).nullable().optional(),
  coverObjectKey: z.string().trim().min(1).max(512).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  objectKey: z.string().trim().min(1).max(512),
  fileName: z.string().trim().min(1).max(255),
  status: z.literal("draft").default("draft"),
  isFeatured: z.boolean().default(false),
  isImportant: z.boolean().default(false),
  expirationDate: z.string().datetime({ offset: true }).nullable().optional(),
  access: libraryDocumentAccessInputSchema.optional(),
})
export type LibraryDocumentInput = z.output<typeof libraryDocumentInputSchema>

export const libraryDocumentUpdateInputSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().max(3000).nullable().optional(),
  categoryId: z.string().trim().min(1).max(100).optional(),
  subcategoryId: z.string().trim().min(1).max(100).nullable().optional(),
  author: z.string().trim().max(200).nullable().optional(),
  issuingDepartmentId: z.string().trim().min(1).max(100).nullable().optional(),
  publicationDate: z.string().datetime({ offset: true }).nullable().optional(),
  language: z.string().trim().min(1).max(50).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  isFeatured: z.boolean().optional(),
  isImportant: z.boolean().optional(),
  expirationDate: z.string().datetime({ offset: true }).nullable().optional(),
  access: libraryDocumentAccessInputSchema.optional(),
})
export type LibraryDocumentUpdateInput = z.output<
  typeof libraryDocumentUpdateInputSchema
>

export const libraryDocumentReplaceInputSchema = z.object({
  objectKey: z.string().trim().min(1).max(512),
  fileName: z.string().trim().min(1).max(255),
  changeDescription: z.string().trim().max(1000).nullable().optional(),
})
export type LibraryDocumentReplaceInput = z.output<
  typeof libraryDocumentReplaceInputSchema
>

export const libraryDocumentListQuerySchema = listQuerySchema({
  filterFields: [
    "title",
    "category",
    "subcategory",
    "publicationDate",
    "mimeType",
    "issuingDepartment",
  ],
  dateFields: ["publicationDate"],
  sortFields: ["title", "publicationDate", "createdAt"],
  defaultSort: "createdAt",
})
export type LibraryDocumentListQuery = z.output<
  typeof libraryDocumentListQuerySchema
>

export const ENROLLMENT_STATUSES = [
  "active",
  "completed",
  "pending_approval",
  "rejected",
] as const
export const ENROLLMENT_STATUS_LABELS = {
  active: "Active",
  completed: "Completed",
  pending_approval: "Pending approval",
  rejected: "Rejected",
} as const satisfies Record<(typeof ENROLLMENT_STATUSES)[number], string>

export const enrollmentInputSchema = z.object({
  courseId: idSchema,
  employeeId: idSchema,
})
export type EnrollmentInput = z.output<typeof enrollmentInputSchema>

/** Learner self-enroll or request (actor is the employee). */
export const learningEnrollmentInputSchema = z.object({
  courseId: idSchema,
})
export type LearningEnrollmentInput = z.output<
  typeof learningEnrollmentInputSchema
>

export const CERTIFICATE_STATUSES = ["issued", "revoked"] as const
export const CERTIFICATE_STATUS_LABELS = {
  issued: "Issued",
  revoked: "Revoked",
} as const satisfies Record<(typeof CERTIFICATE_STATUSES)[number], string>

export const QUESTION_TYPES = [
  "multiple_choice",
  "true_false",
  "short_answer",
  "essay",
] as const
export const QUESTION_TYPE_LABELS = {
  multiple_choice: "Multiple choice",
  true_false: "True / false",
  short_answer: "Short answer",
  essay: "Essay",
} as const satisfies Record<(typeof QUESTION_TYPES)[number], string>

export const ATTEMPT_STATUSES = [
  "in_progress",
  "submitted",
  "pending_manual_grading",
  "graded",
  "released",
] as const
export const ATTEMPT_STATUS_LABELS = {
  in_progress: "In progress",
  submitted: "Submitted",
  pending_manual_grading: "Pending grading",
  graded: "Graded",
  released: "Released",
} as const satisfies Record<(typeof ATTEMPT_STATUSES)[number], string>

const assessmentOptionInputSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Option label is required.")
    .max(500, "Option label must be at most 500 characters."),
})

const assessmentQuestionInputSchema = z
  .object({
    type: z.enum(QUESTION_TYPES),
    prompt: z
      .string()
      .trim()
      .min(1, "Question prompt is required.")
      .max(5000, "Question prompt must be at most 5000 characters."),
    marks: z.number().int().min(1).max(1000).default(1),
    correctBoolean: z.boolean().optional(),
    correctOptionIndex: z.number().int().min(0).optional(),
    options: z.array(assessmentOptionInputSchema).max(12).optional(),
  })
  .superRefine((question, ctx) => {
    if (question.type === "multiple_choice") {
      const options = question.options ?? []
      if (options.length < 2) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: "Multiple-choice questions need at least two options.",
        })
      }
      if (
        question.correctOptionIndex == null ||
        question.correctOptionIndex >= options.length
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["correctOptionIndex"],
          message: "Select the correct option.",
        })
      }
    } else if (question.type === "true_false") {
      if (question.correctBoolean == null) {
        ctx.addIssue({
          code: "custom",
          path: ["correctBoolean"],
          message: "Set the correct true/false answer.",
        })
      }
    }
  })

export const assessmentInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Title is required.")
      .max(120, "Title must be at most 120 characters."),
    lessonId: optionalIdSchema,
    passingScorePercent: z.number().int().min(0).max(100).default(70),
    maxAttempts: z.number().int().min(1).max(100).nullable().optional(),
    timeLimitSeconds: z
      .number()
      .int()
      .min(30)
      .max(86_400)
      .nullable()
      .optional(),
    availableFrom: z.coerce.date().nullable().optional(),
    availableUntil: z.coerce.date().nullable().optional(),
    requiredForCompletion: z.boolean().default(false),
    questions: z
      .array(assessmentQuestionInputSchema)
      .min(1, "Add at least one question.")
      .max(100),
  })
  .refine(
    (value) =>
      !value.availableFrom ||
      !value.availableUntil ||
      value.availableFrom <= value.availableUntil,
    {
      path: ["availableUntil"],
      message: "Availability end must be on or after the start.",
    }
  )
export type AssessmentInput = z.output<typeof assessmentInputSchema>

/** Soft-flag updates always allowed; full replace only before attempts exist. */
export const assessmentUpdateInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Title is required.")
      .max(120, "Title must be at most 120 characters.")
      .optional(),
    lessonId: patchOptionalIdSchema,
    passingScorePercent: z.number().int().min(0).max(100).optional(),
    maxAttempts: z.number().int().min(1).max(100).nullable().optional(),
    timeLimitSeconds: z
      .number()
      .int()
      .min(30)
      .max(86_400)
      .nullable()
      .optional(),
    availableFrom: z.coerce.date().nullable().optional(),
    availableUntil: z.coerce.date().nullable().optional(),
    requiredForCompletion: z.boolean().optional(),
    questions: z
      .array(assessmentQuestionInputSchema)
      .min(1)
      .max(100)
      .optional(),
  })
  .refine(
    (value) =>
      !value.availableFrom ||
      !value.availableUntil ||
      value.availableFrom <= value.availableUntil,
    {
      path: ["availableUntil"],
      message: "Availability end must be on or after the start.",
    }
  )
export type AssessmentUpdateInput = z.output<typeof assessmentUpdateInputSchema>

export const attemptAnswersInputSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: idSchema,
        selectedOptionId: idSchema.nullable().optional(),
        booleanAnswer: z.boolean().nullable().optional(),
        textAnswer: z
          .string()
          .max(20000)
          .nullable()
          .optional()
          .transform((value) => (value == null || value === "" ? null : value)),
      })
    )
    .max(100),
})
export type AttemptAnswersInput = z.output<typeof attemptAnswersInputSchema>

export const gradeAttemptInputSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: idSchema,
        marksAwarded: z.number().int().min(0).max(1000),
        feedback: z
          .string()
          .max(5000)
          .nullable()
          .optional()
          .transform((value) => (value == null || value === "" ? null : value)),
      })
    )
    .min(1)
    .max(100),
})
export type GradeAttemptInput = z.output<typeof gradeAttemptInputSchema>

const orgMediaMimeList = Object.values(MEDIA_ALLOWED_MIME).flat()

export const assignmentInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title is required.")
    .max(120, "Title must be at most 120 characters."),
  instructions: z.string().max(20_000).default(""),
  deadlineAt: z.coerce.date(),
  maxMarks: z.number().int().min(1).max(1000).default(100),
  allowLate: z.boolean().default(false),
  acceptMimeTypes: z
    .array(z.string().trim().min(1).max(120))
    .max(32)
    .nullable()
    .optional()
    .transform((value) => (value == null || value.length === 0 ? null : value)),
  maxFileBytes: z
    .number()
    .int()
    .min(1)
    .max(MEDIA_MAX_BYTES)
    .nullable()
    .optional(),
  requiredForCompletion: z.boolean().default(false),
  reminderHoursBefore: z
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .nullable()
    .optional(),
})
export type AssignmentInput = z.output<typeof assignmentInputSchema>

export const assignmentUpdateInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title is required.")
    .max(120, "Title must be at most 120 characters.")
    .optional(),
  instructions: z.string().max(20_000).optional(),
  deadlineAt: z.coerce.date().optional(),
  maxMarks: z.number().int().min(1).max(1000).optional(),
  allowLate: z.boolean().optional(),
  acceptMimeTypes: z
    .array(z.string().trim().min(1).max(120))
    .max(32)
    .nullable()
    .optional()
    .transform((value) =>
      value === undefined
        ? undefined
        : value == null || value.length === 0
          ? null
          : value
    ),
  maxFileBytes: z
    .number()
    .int()
    .min(1)
    .max(MEDIA_MAX_BYTES)
    .nullable()
    .optional(),
  requiredForCompletion: z.boolean().optional(),
  reminderHoursBefore: z
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .nullable()
    .optional(),
})
export type AssignmentUpdateInput = z.output<typeof assignmentUpdateInputSchema>

export const assignmentSubmissionUploadUrlInputSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().min(1).max(MEDIA_MAX_BYTES),
})
export type AssignmentSubmissionUploadUrlInput = z.output<
  typeof assignmentSubmissionUploadUrlInputSchema
>

export const assignmentSubmissionInputSchema = z
  .object({
    textAnswer: z
      .string()
      .max(20_000)
      .nullable()
      .optional()
      .transform((value) => (value == null || value === "" ? null : value)),
    objectKey: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .nullable()
      .optional()
      .transform((value) => (value == null || value === "" ? null : value)),
  })
  .refine((value) => value.textAnswer != null || value.objectKey != null, {
    message: "Provide text and/or a file for the submission.",
    path: ["textAnswer"],
  })
export type AssignmentSubmissionInput = z.output<
  typeof assignmentSubmissionInputSchema
>

export const gradeAssignmentSubmissionInputSchema = z.object({
  gradeMarks: z.number().int().min(0).max(1000),
  feedback: z
    .string()
    .max(5000)
    .nullable()
    .optional()
    .transform((value) => (value == null || value === "" ? null : value)),
})
export type GradeAssignmentSubmissionInput = z.output<
  typeof gradeAssignmentSubmissionInputSchema
>

/** Flattened org media allowlist used when an assignment leaves MIME types open. */
export const ASSIGNMENT_DEFAULT_ACCEPT_MIME = orgMediaMimeList

export const userInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(80),
  roleId: idSchema.optional(),
})
export const createUserInputSchema = userInputSchema.extend({
  roleId: idSchema,
  email: z.string().trim().email("Enter a valid email.").toLowerCase(),
  password: z.string().min(8).max(128),
})
export type UserInput = z.output<typeof userInputSchema>
export type CreateUserInput = z.output<typeof createUserInputSchema>

export const roleInputSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().trim().min(1).max(80),
  description: z
    .string()
    .trim()
    .max(240)
    .optional()
    .nullable()
    .transform((value) => value || null),
  permissionIds: z
    .array(idSchema)
    .max(64)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Choose each permission only once."
    ),
})
export type RoleInput = z.output<typeof roleInputSchema>
export const roleUpdateInputSchema = roleInputSchema.extend({
  permissionIds: roleInputSchema.shape.permissionIds.optional(),
})
export type RoleUpdateInput = z.output<typeof roleUpdateInputSchema>

export const ACTIONS = ["manage", "create", "read", "update", "delete"] as const
export const SUBJECTS = [
  "all",
  "Employee",
  "Department",
  "Section",
  "Course",
  "Enrollment",
  "Assessment",
  "Assignment",
  "Certificate",
  "CertificateTemplate",
  "OrganizationSettings",
  "LibraryCategory",
  "LibraryDocument",
  "LibraryReport",
  "User",
  "Role",
  "Permission",
  "AuditLog",
] as const
export const permissionInputSchema = z.object({
  subject: z.enum(SUBJECTS),
  action: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z][a-z0-9:_-]*$/),
  conditions: z
    .record(z.string(), z.json())
    .nullable()
    .transform((value) => (value && Object.keys(value).length ? value : null)),
})
export type PermissionInput = z.output<typeof permissionInputSchema>

export const auditListQuerySchema = pageQuerySchema
  .extend({
    q: z.string().trim().max(255).optional(),
    actor: z.string().trim().max(255).optional(),
    actorId: z.string().trim().min(1).max(255).optional(),
    action: z.string().trim().min(1).max(80).optional(),
    resourceType: z.string().trim().min(1).max(80).optional(),
    resourceId: z.string().trim().min(1).max(255).optional(),
    status: z.enum(["success", "failed"]).optional(),
    sort: z.enum(["newest", "oldest"]).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ["to"],
    message: "End date must be on or after start date.",
  })
export type AuditListQuery = z.output<typeof auditListQuerySchema>
export const employeeListQuerySchema = listQuerySchema({
  filterFields: [
    "employeeNumber",
    "name",
    "email",
    "sectionName",
    "departmentName",
    "createdAt",
  ],
  dateFields: ["createdAt"],
  sortFields: ["employeeNumber", "name", "email", "createdAt"],
  defaultSort: "createdAt",
})
export type EmployeeListQuery = z.output<typeof employeeListQuerySchema>
export const departmentListQuerySchema = listQuerySchema({
  filterFields: ["name", "createdAt"],
  dateFields: ["createdAt"],
  sortFields: ["name", "createdAt"],
  defaultSort: "name",
})
export type DepartmentListQuery = z.output<typeof departmentListQuerySchema>

export const libraryCategoryListQuerySchema = listQuerySchema({
  filterFields: ["name", "status", "createdAt"],
  dateFields: ["createdAt"],
  sortFields: ["name", "createdAt"],
  defaultSort: "name",
})
export type LibraryCategoryListQuery = z.output<
  typeof libraryCategoryListQuerySchema
>
export const sectionListQuerySchema = listQuerySchema({
  filterFields: ["name", "departmentName", "createdAt"],
  dateFields: ["createdAt"],
  sortFields: ["name", "createdAt"],
  defaultSort: "name",
}).extend({
  departmentId: z.string().trim().min(1).max(255).optional(),
})
export type SectionListQuery = z.output<typeof sectionListQuerySchema>
export const courseListQuerySchema = listQuerySchema({
  filterFields: ["code", "title", "status", "delivery", "createdAt"],
  dateFields: ["createdAt"],
  sortFields: ["code", "title", "status", "createdAt", "updatedAt"],
  defaultSort: "createdAt",
})
export type CourseListQuery = z.output<typeof courseListQuerySchema>
export const enrollmentListQuerySchema = listQuerySchema({
  filterFields: [
    "employeeNumber",
    "employeeName",
    "courseCode",
    "courseTitle",
    "status",
    "createdAt",
  ],
  dateFields: ["createdAt"],
  sortFields: ["employeeNumber", "courseCode", "status", "createdAt"],
  defaultSort: "createdAt",
})
export type EnrollmentListQuery = z.output<typeof enrollmentListQuerySchema>
export const certificateListQuerySchema = listQuerySchema({
  filterFields: [
    "certificateNumber",
    "employeeName",
    "courseTitle",
    "status",
    "issuedAt",
  ],
  dateFields: ["issuedAt"],
  sortFields: ["certificateNumber", "issuedAt"],
  defaultSort: "issuedAt",
})
export type CertificateListQuery = z.output<typeof certificateListQuerySchema>

/** Max bytes for an optional certificate-template logo upload. */
export const CERTIFICATE_LOGO_MAX_BYTES = 2 * 1024 * 1024
export const CERTIFICATE_LOGO_ALLOWED_MIME = [
  "image/png",
  "image/jpeg",
] as const

export const certificateTemplateInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title is required.")
    .max(120, "Title must be at most 120 characters."),
  issuerName: z
    .string()
    .trim()
    .min(1, "Issuer name is required.")
    .max(120, "Issuer name must be at most 120 characters."),
  // Optional on PUT: omit keeps the existing logo; null clears it.
  logoObjectKey: z
    .union([z.string().trim().min(1).max(512), z.null()])
    .optional(),
})
export type CertificateTemplateInput = z.output<
  typeof certificateTemplateInputSchema
>

export const certificateLogoUploadUrlInputSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().min(1).max(CERTIFICATE_LOGO_MAX_BYTES),
})
export type CertificateLogoUploadUrlInput = z.output<
  typeof certificateLogoUploadUrlInputSchema
>

export const organizationSettingsInputSchema = z.object({
  assignmentReminderHoursBefore: z
    .number()
    .int()
    .min(1, "Reminder lead time must be at least 1 hour.")
    .max(168, "Reminder lead time must be at most 168 hours.")
    .optional(),
})
export type OrganizationSettingsInput = z.output<
  typeof organizationSettingsInputSchema
>

/** Stable product notification type keys (CAP-17). */
export const NOTIFICATION_TYPES = {
  enrollmentRequested: "enrollment.requested",
  enrollmentApproved: "enrollment.approved",
  enrollmentRejected: "enrollment.rejected",
  assessmentResultsReleased: "assessment.results_released",
  assignmentDeadlineReminder: "assignment.deadline_reminder",
  courseCompleted: "course.completed",
  certificateIssued: "certificate.issued",
} as const

export type Page<T> = { items: T[]; total: number }
