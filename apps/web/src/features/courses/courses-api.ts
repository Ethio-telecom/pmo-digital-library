import type {
  CourseInput,
  CourseModuleInput,
  CourseModuleUpdateInput,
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
  courseUpdateInputSchema,
  DELIVERY_TYPE_LABELS,
  DELIVERY_TYPES,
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
}
export type CourseStatus = (typeof COURSE_STATUSES)[number]
export type DeliveryType = (typeof DELIVERY_TYPES)[number]

export type Course = {
  id: string
  code: string
  title: string
  description: string | null
  deliveryType: DeliveryType
  status: CourseStatus
  capacity: number | null
  createdBy: string | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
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
