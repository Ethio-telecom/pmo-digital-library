import type {
  CourseInput,
  CourseModuleInput,
  CourseModuleUpdateInput,
  CoursePrerequisitesInput,
  CourseUpdateInput,
  LessonInput,
  LessonUpdateInput,
  Page,
} from "@et/contracts"
import {
  COURSE_STATUS_LABELS,
  COURSE_STATUSES,
  courseInputSchema,
  courseModuleInputSchema,
  courseModuleUpdateInputSchema,
  coursePrerequisitesInputSchema,
  courseUpdateInputSchema,
  DELIVERY_TYPE_LABELS,
  DELIVERY_TYPES,
  ENROLLMENT_MODE_LABELS,
  ENROLLMENT_MODES,
  lessonInputSchema,
  lessonUpdateInputSchema,
} from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api, json } from "@/lib/api"
import { type ListQuery, listQueryString } from "@/lib/table-search-params"

export {
  COURSE_STATUS_LABELS,
  COURSE_STATUSES,
  DELIVERY_TYPE_LABELS,
  DELIVERY_TYPES,
  ENROLLMENT_MODE_LABELS,
  ENROLLMENT_MODES,
}
export type CourseStatus = (typeof COURSE_STATUSES)[number]
export type DeliveryType = (typeof DELIVERY_TYPES)[number]
export type EnrollmentMode = (typeof ENROLLMENT_MODES)[number]

export type Course = {
  id: string
  code: string
  title: string
  description: string | null
  deliveryType: DeliveryType
  status: CourseStatus
  enrollmentMode: EnrollmentMode
  capacity: number | null
  createdBy: string | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export type CoursePrerequisite = {
  id: string
  code: string
  title: string
  status: CourseStatus
}

export type Lesson = {
  id: string
  moduleId: string
  title: string
  content: string
  isMandatory: boolean
  requireSequential: boolean
  position: number
  createdAt: string
  updatedAt: string
  resources?: CourseResource[]
  video?: LessonVideo | null
}

export type CourseResource = {
  id: string
  lessonId: string
  kind: "document" | "audio" | "image"
  title: string
  mimeType: string
  sizeBytes: number
  downloadAllowed: boolean
  createdAt: string
}

export type LessonVideoRendition = {
  id: string
  label: string
  heightPx: number
}

export type LessonVideo = {
  id: string
  mimeType: string
  sizeBytes: number
  durationSeconds: number | null
  completionThresholdPercent: number
  captionCount: number
  renditions: LessonVideoRendition[]
}

export type CourseModule = {
  id: string
  courseId: string
  title: string
  position: number
  createdAt: string
  updatedAt: string
}

export type CourseDetail = Course & {
  modules: Array<CourseModule & { lessons: Lesson[] }>
  enrollmentCount?: number
  prerequisites: CoursePrerequisite[]
}

export type CreateCourseInput = CourseInput
export type UpdateCourseInput = CourseUpdateInput

export async function listCourses(
  query: ListQuery = { page: 1, perPage: 20 }
): Promise<Page<Course>> {
  return api<Page<Course>>(`/api/v1/courses?${listQueryString(query)}`)
}

export async function getCourse(id: string): Promise<CourseDetail> {
  return api<CourseDetail>(`/api/v1/courses/${encodeURIComponent(id)}`)
}

export async function createCourse(input: CourseInput): Promise<Course> {
  return api<Course>(
    "/api/v1/courses",
    json("POST", courseInputSchema.parse(input))
  )
}

export async function updateCourse(
  id: string,
  input: CourseUpdateInput
): Promise<Course> {
  return api<Course>(
    `/api/v1/courses/${encodeURIComponent(id)}`,
    json("PATCH", courseUpdateInputSchema.parse(input))
  )
}

export async function publishCourse(id: string): Promise<Course> {
  return api<Course>(`/api/v1/courses/${encodeURIComponent(id)}/publish`, {
    method: "POST",
  })
}

export async function archiveCourse(id: string): Promise<Course> {
  return api<Course>(`/api/v1/courses/${encodeURIComponent(id)}/archive`, {
    method: "POST",
  })
}

export async function setCoursePrerequisites(
  id: string,
  input: CoursePrerequisitesInput
): Promise<CoursePrerequisite[]> {
  return api<CoursePrerequisite[]>(
    `/api/v1/courses/${encodeURIComponent(id)}/prerequisites`,
    json("PUT", coursePrerequisitesInputSchema.parse(input))
  )
}

export async function addModule(
  courseId: string,
  input: CourseModuleInput
): Promise<CourseModule> {
  return api<CourseModule>(
    `/api/v1/courses/${encodeURIComponent(courseId)}/modules`,
    json("POST", courseModuleInputSchema.parse(input))
  )
}

export async function updateModule(
  moduleId: string,
  input: CourseModuleUpdateInput
): Promise<CourseModule> {
  return api<CourseModule>(
    `/api/v1/modules/${encodeURIComponent(moduleId)}`,
    json("PATCH", courseModuleUpdateInputSchema.parse(input))
  )
}

export async function deleteModule(moduleId: string): Promise<{ ok: true }> {
  return api<{ ok: true }>(`/api/v1/modules/${encodeURIComponent(moduleId)}`, {
    method: "DELETE",
  })
}

export async function addLesson(
  moduleId: string,
  input: LessonInput
): Promise<Lesson> {
  return api<Lesson>(
    `/api/v1/modules/${encodeURIComponent(moduleId)}/lessons`,
    json("POST", lessonInputSchema.parse(input))
  )
}

export async function updateLesson(
  lessonId: string,
  input: LessonUpdateInput
): Promise<Lesson> {
  return api<Lesson>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}`,
    json("PATCH", lessonUpdateInputSchema.parse(input))
  )
}

export async function deleteLesson(lessonId: string): Promise<{ ok: true }> {
  return api<{ ok: true }>(`/api/v1/lessons/${encodeURIComponent(lessonId)}`, {
    method: "DELETE",
  })
}

export const coursePageQueryOptions = (query: ListQuery) =>
  queryOptions({
    queryKey: ["courses", "page", query] as const,
    queryFn: () => listCourses(query),
  })

export const courseQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["courses", id] as const,
    queryFn: () => getCourse(id),
  })

export type MediaUploadUrl = { uploadUrl: string; objectKey: string }

/** Requests a presigned upload URL, PUTs the bytes to storage, and returns the key. */
export async function uploadResourceFile(
  lessonId: string,
  input: {
    kind: "document" | "audio" | "image"
    file: File
    contentType: string
  }
): Promise<string> {
  const presign = await api<MediaUploadUrl>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/media/upload-url`,
    json("POST", {
      purpose: "resource",
      kind: input.kind,
      filename: input.file.name,
      contentType: input.contentType,
      sizeBytes: input.file.size,
    })
  )
  const put = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": input.contentType },
    body: input.file,
  })
  if (!put.ok) throw new Error("Upload failed")
  return presign.objectKey
}

export async function attachResource(
  lessonId: string,
  input: {
    objectKey: string
    kind: "document" | "audio" | "image"
    title: string
    downloadAllowed: boolean
  }
): Promise<CourseResource> {
  return api<CourseResource>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/resources`,
    json("POST", input)
  )
}

export async function updateResource(
  resourceId: string,
  input: { title?: string; downloadAllowed?: boolean }
): Promise<CourseResource> {
  return api<CourseResource>(
    `/api/v1/resources/${encodeURIComponent(resourceId)}`,
    json("PATCH", input)
  )
}

export async function deleteResource(
  resourceId: string
): Promise<{ ok: true }> {
  return api<{ ok: true }>(
    `/api/v1/resources/${encodeURIComponent(resourceId)}`,
    { method: "DELETE" }
  )
}

/** Presigns, PUTs bytes, and returns the object key for a lesson video. */
export async function uploadVideoFile(
  lessonId: string,
  file: File,
  contentType: string
): Promise<string> {
  const presign = await api<MediaUploadUrl>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/media/upload-url`,
    json("POST", {
      purpose: "video",
      filename: file.name,
      contentType,
      sizeBytes: file.size,
    })
  )
  const put = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  })
  if (!put.ok) throw new Error("Upload failed")
  return presign.objectKey
}

export async function attachVideo(
  lessonId: string,
  input: { objectKey: string; durationSeconds?: number }
): Promise<LessonVideo> {
  return api<LessonVideo>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/video`,
    json("POST", input)
  )
}

export async function removeVideo(lessonId: string): Promise<{ ok: true }> {
  return api<{ ok: true }>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/video`,
    { method: "DELETE" }
  )
}

/** Presigns, PUTs a WebVTT caption file, and attaches it to the lesson video. */
export async function uploadCaptionFile(
  lessonId: string,
  input: { language: string; label: string; file: File }
): Promise<void> {
  const presign = await api<MediaUploadUrl>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/video/captions/upload-url`,
    json("POST", {
      language: input.language,
      label: input.label,
      filename: input.file.name,
      sizeBytes: input.file.size,
    })
  )
  const put = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "text/vtt" },
    body: input.file,
  })
  if (!put.ok) throw new Error("Upload failed")
  await api(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/video/captions`,
    json("POST", {
      objectKey: presign.objectKey,
      language: input.language,
      label: input.label,
    })
  )
}

/** Presigns, PUTs an alternate rendition video, and attaches it. */
export async function uploadRenditionFile(
  lessonId: string,
  input: { label: string; heightPx: number; file: File }
): Promise<void> {
  const presign = await api<MediaUploadUrl>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/video/renditions/upload-url`,
    json("POST", {
      label: input.label,
      heightPx: input.heightPx,
      filename: input.file.name,
      sizeBytes: input.file.size,
    })
  )
  const put = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4" },
    body: input.file,
  })
  if (!put.ok) throw new Error("Upload failed")
  await api(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/video/renditions`,
    json("POST", {
      objectKey: presign.objectKey,
      label: input.label,
      heightPx: input.heightPx,
    })
  )
}
