import type {
  EnrollmentInput,
  LearningEnrollmentInput,
  Page,
  PageQuery,
} from "@et/contracts"
import {
  ENROLLMENT_MODE_LABELS,
  ENROLLMENT_MODES,
  ENROLLMENT_STATUS_LABELS,
  type ENROLLMENT_STATUSES,
  enrollmentInputSchema,
  learningEnrollmentInputSchema,
} from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api, json } from "@/lib/api"
import { type ListQuery, listQueryString } from "@/lib/table-search-params"

export { ENROLLMENT_MODE_LABELS, ENROLLMENT_MODES, ENROLLMENT_STATUS_LABELS }
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number]
export type EnrollmentMode = (typeof ENROLLMENT_MODES)[number]

export type Enrollment = {
  id: string
  employeeId: string
  courseId: string
  status: EnrollmentStatus
  enrolledAt: string
  completedAt: string | null
  decidedAt?: string | null
  decidedBy?: string | null
  createdAt: string
  updatedAt: string
  employeeNumber: string
  employeeName: string
  courseCode: string
  courseTitle: string
}

export type Progress = {
  totalLessons: number
  mandatoryLessons: number
  completedLessons: number
  completedMandatory: number
  percent: number
  completed: boolean
}

export type LearnerCourseSummary = {
  id: string
  status: EnrollmentStatus
  enrolledAt: string
  completedAt: string | null
  course: {
    id: string
    code: string
    title: string
    description: string | null
    status: string
  }
  progress: Progress
}

export type LearnerLesson = {
  id: string
  moduleId: string
  title: string
  content: string
  isMandatory: boolean
  requireSequential: boolean
  position: number
  completed: boolean
  completedAt: string | null
  locked: boolean
  hasVideo: boolean
  videoPercent: number
}

export type LearnerModule = {
  id: string
  title: string
  position: number
  lessons: LearnerLesson[]
}

export type LearnerCertificate = {
  id: string
  certificateNumber: string
  verificationCode: string
  status: string
  issuedAt: string
}

export type LearnerAssessmentSummary = {
  id: string
  title: string
  lessonId: string | null
  requiredForCompletion: boolean
  passingScorePercent: number
  maxAttempts: number | null
  timeLimitSeconds: number | null
  availableFrom: string | null
  availableUntil: string | null
  attemptCount: number
  latestStatus: string | null
  passed: boolean | null
  scorePercent: number | null
}

export type LearnerAssignmentSummary = {
  id: string
  title: string
  deadlineAt: string
  maxMarks: number
  allowLate: boolean
  requiredForCompletion: boolean
  submissionStatus: string | null
  gradeMarks: number | null
  submittedAt: string | null
}

export type LearnerCourse = {
  id: string
  code: string
  title: string
  description: string | null
  enrollment: {
    id: string
    status: EnrollmentStatus
    enrolledAt: string
    completedAt: string | null
  }
  certificate: LearnerCertificate | null
  modules: LearnerModule[]
  assessments?: LearnerAssessmentSummary[]
  assignments?: LearnerAssignmentSummary[]
  progress: Progress
}

export type EnrollInput = EnrollmentInput

export async function listEnrollments(
  query: ListQuery = { page: 1, perPage: 20 }
): Promise<Page<Enrollment>> {
  return api<Page<Enrollment>>(`/api/v1/enrollments?${listQueryString(query)}`)
}

export async function createEnrollment(
  input: EnrollmentInput
): Promise<Enrollment> {
  return api<Enrollment>(
    "/api/v1/enrollments",
    json("POST", enrollmentInputSchema.parse(input))
  )
}

export async function selfEnroll(
  input: LearningEnrollmentInput
): Promise<Enrollment> {
  return api<Enrollment>(
    "/api/v1/learning/enrollments",
    json("POST", learningEnrollmentInputSchema.parse(input))
  )
}

export async function approveEnrollment(id: string): Promise<Enrollment> {
  return api<Enrollment>(
    `/api/v1/enrollments/${encodeURIComponent(id)}/approve`,
    { method: "POST" }
  )
}

export async function rejectEnrollment(id: string): Promise<Enrollment> {
  return api<Enrollment>(
    `/api/v1/enrollments/${encodeURIComponent(id)}/reject`,
    { method: "POST" }
  )
}

export type CatalogCourse = {
  id: string
  code: string
  title: string
  description: string | null
  status: string
  enrollmentMode: EnrollmentMode
  capacity: number | null
  createdAt: string
  prerequisites: Array<{ id: string; code: string; title: string }>
  unmetPrerequisites: Array<{ id: string; code: string; title: string }>
  prerequisitesMet: boolean
  atCapacity: boolean
  enrollment: { id: string; status: EnrollmentStatus } | null
  canEnroll: boolean
  canRequest: boolean
}

export async function listCatalog(
  query: PageQuery = { page: 1, perPage: 20 }
): Promise<Page<CatalogCourse>> {
  const params = new URLSearchParams({
    page: String(query.page),
    perPage: String(query.perPage),
  })
  return api<Page<CatalogCourse>>(`/api/v1/learning/catalog?${params}`)
}

export async function listMyCourses(): Promise<LearnerCourseSummary[]> {
  return api<LearnerCourseSummary[]>("/api/v1/learning/my-courses")
}

export async function getLearnerCourse(id: string): Promise<LearnerCourse> {
  return api<LearnerCourse>(
    `/api/v1/learning/courses/${encodeURIComponent(id)}`
  )
}

export type CompleteLessonResult = {
  lessonId: string
  lessonProgress: { lessonId: string; completedAt: string }
  progress: Progress
  completed: boolean
}

export async function completeLesson(
  lessonId: string
): Promise<CompleteLessonResult> {
  return api<CompleteLessonResult>(
    `/api/v1/learning/lessons/${encodeURIComponent(lessonId)}/complete`,
    { method: "POST" }
  )
}

export type LearnerResource = {
  id: string
  kind: "document" | "audio" | "image"
  title: string
  mimeType: string
  sizeBytes: number
  downloadAllowed: boolean
  url: string
}

export type LearnerVideoCaption = {
  language: string
  label: string
  url: string
}

export type LearnerVideoRendition = {
  label: string
  heightPx: number
  url: string
}

export type LearnerVideo = {
  streamUrl: string
  mimeType: string
  durationSeconds: number | null
  completionThresholdPercent: number
  lastPositionSeconds: number
  percent: number
  captions: LearnerVideoCaption[]
  renditions: LearnerVideoRendition[]
}

export type LessonMedia = {
  video: LearnerVideo | null
  resources: LearnerResource[]
}

export async function getLessonMedia(lessonId: string): Promise<LessonMedia> {
  return api<LessonMedia>(
    `/api/v1/learning/lessons/${encodeURIComponent(lessonId)}/media`
  )
}

export async function getResourceUrl(
  resourceId: string
): Promise<{ url: string; disposition: "inline" | "attachment" }> {
  return api<{ url: string; disposition: "inline" | "attachment" }>(
    `/api/v1/learning/resources/${encodeURIComponent(resourceId)}/url`
  )
}

export type VideoProgressResult = {
  percent: number
  videoCompleted: boolean
  lessonCompleted: boolean
  progress: Progress
  completed: boolean
}

export async function recordVideoProgress(
  lessonId: string,
  input: { positionSeconds: number; durationSeconds?: number }
): Promise<VideoProgressResult> {
  return api<VideoProgressResult>(
    `/api/v1/learning/lessons/${encodeURIComponent(lessonId)}/video-progress`,
    json("POST", input)
  )
}

export const lessonMediaQueryOptions = (lessonId: string) =>
  queryOptions({
    queryKey: ["learning", "media", lessonId] as const,
    queryFn: () => getLessonMedia(lessonId),
  })

export const enrollmentPageQueryOptions = (query: ListQuery) =>
  queryOptions({
    queryKey: ["enrollments", "page", query] as const,
    queryFn: () => listEnrollments(query),
  })

export const myCoursesQueryOptions = queryOptions({
  queryKey: ["learning", "my-courses"] as const,
  queryFn: listMyCourses,
})

export const catalogQueryOptions = (
  query: PageQuery = { page: 1, perPage: 20 }
) =>
  queryOptions({
    queryKey: ["learning", "catalog", query] as const,
    queryFn: () => listCatalog(query),
  })

export const learnerCourseQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["learning", "course", id] as const,
    queryFn: () => getLearnerCourse(id),
  })
