import type {
  AssignmentInput,
  AssignmentSubmissionInput,
  AssignmentSubmissionUploadUrlInput,
  AssignmentUpdateInput,
  GradeAssignmentSubmissionInput,
} from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api, json } from "@/lib/api"

export type SubmissionStatus = "submitted" | "graded"

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  submitted: "Submitted",
  graded: "Graded",
}

export type AssignmentSummary = {
  id: string
  courseId: string
  title: string
  instructions: string
  deadlineAt: string
  maxMarks: number
  allowLate: boolean
  acceptMimeTypes: string[] | null
  maxFileBytes: number | null
  requiredForCompletion: boolean
  reminderHoursBefore: number | null
  createdAt: string
  updatedAt: string
}

export type AssignmentSubmission = {
  id: string
  assignmentId: string
  enrollmentId: string
  status: SubmissionStatus
  textAnswer: string | null
  objectKey: string | null
  mimeType: string | null
  sizeBytes: number | null
  submittedAt: string
  gradeMarks: number | null
  feedback: string | null
  gradedAt: string | null
  gradedBy: string | null
  createdAt: string
  updatedAt: string
  employeeId?: string
  employeeName?: string | null
  employeeNumber?: string | null
}

export type LearnerAssignmentView = AssignmentSummary & {
  enrollmentId: string
  submission: AssignmentSubmission | null
}

export async function listCourseAssignments(
  courseId: string
): Promise<AssignmentSummary[]> {
  return api(`/api/v1/courses/${courseId}/assignments`)
}

export async function getAssignment(id: string): Promise<AssignmentSummary> {
  return api(`/api/v1/assignments/${id}`)
}

export async function createAssignment(
  courseId: string,
  input: AssignmentInput
): Promise<AssignmentSummary> {
  return api(`/api/v1/courses/${courseId}/assignments`, json("POST", input))
}

export async function updateAssignment(
  id: string,
  input: AssignmentUpdateInput
): Promise<AssignmentSummary> {
  return api(`/api/v1/assignments/${id}`, json("PATCH", input))
}

export async function listAssignmentSubmissions(
  assignmentId: string
): Promise<AssignmentSubmission[]> {
  return api(`/api/v1/assignments/${assignmentId}/submissions`)
}

export async function gradeAssignmentSubmission(
  assignmentId: string,
  submissionId: string,
  input: GradeAssignmentSubmissionInput
): Promise<AssignmentSubmission> {
  return api(
    `/api/v1/assignments/${assignmentId}/submissions/${submissionId}/grade`,
    json("POST", input)
  )
}

export async function getLearnerAssignment(
  id: string
): Promise<LearnerAssignmentView> {
  return api(`/api/v1/learning/assignments/${id}`)
}

export async function uploadAssignmentFile(
  assignmentId: string,
  file: File
): Promise<string> {
  const body: AssignmentSubmissionUploadUrlInput = {
    filename: file.name,
    contentType: file.type || "application/octet-stream",
    sizeBytes: file.size,
  }
  const presign = await api<{ uploadUrl: string; objectKey: string }>(
    `/api/v1/learning/assignments/${assignmentId}/submission/upload-url`,
    json("POST", body)
  )
  const put = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": body.contentType },
    body: file,
  })
  if (!put.ok) {
    throw new Error("File upload failed.")
  }
  return presign.objectKey
}

export async function upsertAssignmentSubmission(
  assignmentId: string,
  input: AssignmentSubmissionInput
): Promise<AssignmentSubmission> {
  return api(
    `/api/v1/learning/assignments/${assignmentId}/submission`,
    json("PUT", input)
  )
}

export async function getLearnerSubmissionFileUrl(
  assignmentId: string
): Promise<{ url: string; mimeType: string | null }> {
  return api(`/api/v1/learning/assignments/${assignmentId}/submission/file-url`)
}

export async function getInstructorSubmissionFileUrl(
  assignmentId: string,
  submissionId: string
): Promise<{ url: string; mimeType: string | null }> {
  return api(
    `/api/v1/assignments/${assignmentId}/submissions/${submissionId}/file-url`
  )
}

export function courseAssignmentsQueryOptions(courseId: string) {
  return queryOptions({
    queryKey: ["assignments", "course", courseId],
    queryFn: () => listCourseAssignments(courseId),
  })
}

export function assignmentQueryOptions(id: string) {
  return queryOptions({
    queryKey: ["assignments", id],
    queryFn: () => getAssignment(id),
  })
}

export function assignmentSubmissionsQueryOptions(assignmentId: string) {
  return queryOptions({
    queryKey: ["assignments", assignmentId, "submissions"],
    queryFn: () => listAssignmentSubmissions(assignmentId),
  })
}

export function learnerAssignmentQueryOptions(id: string) {
  return queryOptions({
    queryKey: ["learning", "assignments", id],
    queryFn: () => getLearnerAssignment(id),
  })
}
