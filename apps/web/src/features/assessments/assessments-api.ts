import type {
  AssessmentInput,
  AssessmentUpdateInput,
  AttemptAnswersInput,
  GradeAttemptInput,
} from "@et/contracts"
import {
  ATTEMPT_STATUS_LABELS,
  ATTEMPT_STATUSES,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  assessmentInputSchema,
  assessmentUpdateInputSchema,
  attemptAnswersInputSchema,
  gradeAttemptInputSchema,
} from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api, json } from "@/lib/api"

export {
  ATTEMPT_STATUS_LABELS,
  ATTEMPT_STATUSES,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  assessmentInputSchema,
  assessmentUpdateInputSchema,
  attemptAnswersInputSchema,
  gradeAttemptInputSchema,
}

export type QuestionType = (typeof QUESTION_TYPES)[number]
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number]

export type AssessmentSummary = {
  id: string
  courseId: string
  lessonId: string | null
  title: string
  passingScorePercent: number
  maxAttempts: number | null
  timeLimitSeconds: number | null
  availableFrom: string | null
  availableUntil: string | null
  requiredForCompletion: boolean
  questionCount: number
  createdAt: string
  updatedAt: string
}

export type AssessmentQuestion = {
  id: string
  type: QuestionType
  prompt: string
  position: number
  marks: number
  options: Array<{ id: string; label: string; position: number }>
  correctOptionId?: string | null
  correctBoolean?: boolean | null
}

export type AssessmentDetail = {
  id: string
  courseId: string
  lessonId: string | null
  title: string
  passingScorePercent: number
  maxAttempts: number | null
  timeLimitSeconds: number | null
  availableFrom: string | null
  availableUntil: string | null
  requiredForCompletion: boolean
  createdAt: string
  updatedAt: string
  questions: AssessmentQuestion[]
  enrollmentId?: string
  attempts?: AttemptSummary[]
}

export type AttemptSummary = {
  id: string
  status: AttemptStatus
  startedAt: string
  submittedAt: string | null
  gradedAt: string | null
  releasedAt: string | null
  scorePercent: number | null
  passed: boolean | null
  employeeNumber?: string
  employeeName?: string | null
  employeeEmail?: string | null
  answerCount?: number
  assessmentId?: string
  enrollmentId?: string
}

export type AttemptDetail = {
  id: string
  assessmentId: string
  enrollmentId: string
  status: AttemptStatus
  startedAt: string
  submittedAt: string | null
  gradedAt: string | null
  releasedAt: string | null
  scorePercent: number | null
  passed: boolean | null
  assessment: AssessmentDetail
  answers: Array<{
    questionId: string
    selectedOptionId: string | null
    booleanAnswer: boolean | null
    textAnswer: string | null
    marksAwarded: number | null
    feedback: string | null
  }>
}

export async function listCourseAssessments(
  courseId: string
): Promise<AssessmentSummary[]> {
  return api(`/api/v1/courses/${courseId}/assessments`)
}

export async function getAssessment(
  id: string
): Promise<AssessmentDetail> {
  return api(`/api/v1/assessments/${id}`)
}

export async function createAssessment(
  courseId: string,
  input: AssessmentInput
): Promise<AssessmentDetail> {
  return api(`/api/v1/courses/${courseId}/assessments`, json("POST", input))
}

export async function updateAssessment(
  id: string,
  input: AssessmentUpdateInput
): Promise<AssessmentDetail> {
  return api(`/api/v1/assessments/${id}`, json("PATCH", input))
}

export async function deleteAssessment(id: string): Promise<{ ok: true }> {
  return api(`/api/v1/assessments/${id}`, { method: "DELETE" })
}

export async function listAssessmentAttempts(
  assessmentId: string
): Promise<AttemptSummary[]> {
  return api(`/api/v1/assessments/${assessmentId}/attempts`)
}

export async function getAttempt(attemptId: string): Promise<AttemptDetail> {
  return api(`/api/v1/assessments/attempts/${attemptId}`)
}

export async function gradeAttempt(
  attemptId: string,
  input: GradeAttemptInput
): Promise<AttemptDetail> {
  return api(
    `/api/v1/assessments/attempts/${attemptId}/grade`,
    json("POST", input)
  )
}

export async function releaseAttempt(
  attemptId: string
): Promise<AttemptDetail> {
  return api(`/api/v1/assessments/attempts/${attemptId}/release`, {
    method: "POST",
  })
}

export async function getLearnerAssessment(
  id: string
): Promise<AssessmentDetail> {
  return api(`/api/v1/learning/assessments/${id}`)
}

export async function startAttempt(assessmentId: string): Promise<AttemptDetail> {
  return api(`/api/v1/learning/assessments/${assessmentId}/attempts`, {
    method: "POST",
  })
}

export async function saveAttemptAnswers(
  attemptId: string,
  input: AttemptAnswersInput
): Promise<AttemptDetail> {
  return api(
    `/api/v1/learning/attempts/${attemptId}/answers`,
    json("PATCH", input)
  )
}

export async function submitAttempt(attemptId: string): Promise<AttemptDetail> {
  return api(`/api/v1/learning/attempts/${attemptId}/submit`, {
    method: "POST",
  })
}

export function courseAssessmentsQueryOptions(courseId: string) {
  return queryOptions({
    queryKey: ["assessments", "course", courseId],
    queryFn: () => listCourseAssessments(courseId),
  })
}

export function assessmentQueryOptions(id: string) {
  return queryOptions({
    queryKey: ["assessments", id],
    queryFn: () => getAssessment(id),
  })
}

export function assessmentAttemptsQueryOptions(assessmentId: string) {
  return queryOptions({
    queryKey: ["assessments", assessmentId, "attempts"],
    queryFn: () => listAssessmentAttempts(assessmentId),
  })
}

export function attemptQueryOptions(attemptId: string) {
  return queryOptions({
    queryKey: ["assessments", "attempts", attemptId],
    queryFn: () => getAttempt(attemptId),
  })
}

export function learnerAssessmentQueryOptions(id: string) {
  return queryOptions({
    queryKey: ["learning", "assessments", id],
    queryFn: () => getLearnerAssessment(id),
  })
}
