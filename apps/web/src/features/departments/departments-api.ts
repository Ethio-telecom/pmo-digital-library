import type {
  DepartmentInput,
  DepartmentUpdateInput,
  Page,
} from "@et/contracts"
import {
  departmentInputSchema,
  departmentUpdateInputSchema,
} from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api, json } from "@/lib/api"
import { type ListQuery, listQueryString } from "@/lib/table-search-params"

export type Department = {
  id: string
  name: string
  managerId: string | null
  managerEmployeeNumber: string | null
  managerName: string | null
  managerEmail: string | null
  createdAt: string
  updatedAt: string
}

export async function listDepartments(
  query: ListQuery = { page: 1, perPage: 100 }
): Promise<Page<Department>> {
  return api<Page<Department>>(`/api/v1/departments?${listQueryString(query)}`)
}

export async function getDepartment(id: string): Promise<Department> {
  return api<Department>(`/api/v1/departments/${encodeURIComponent(id)}`)
}

export async function createDepartment(
  input: DepartmentInput
): Promise<Department> {
  return api<Department>(
    "/api/v1/departments",
    json("POST", departmentInputSchema.parse(input))
  )
}

export async function updateDepartment(
  id: string,
  input: DepartmentUpdateInput
): Promise<Department> {
  return api<Department>(
    `/api/v1/departments/${encodeURIComponent(id)}`,
    json("PATCH", departmentUpdateInputSchema.parse(input))
  )
}

export const departmentsQueryOptions = queryOptions({
  queryKey: ["departments", { page: 1, perPage: 100 }] as const,
  queryFn: async () => (await listDepartments()).items,
})

export const departmentPageQueryOptions = (query: ListQuery) =>
  queryOptions({
    queryKey: ["departments", "page", query] as const,
    queryFn: () => listDepartments(query),
  })

export const departmentQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["departments", id] as const,
    queryFn: () => getDepartment(id),
  })
