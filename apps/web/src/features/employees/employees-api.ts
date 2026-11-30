import type { EmployeeInput, EmployeeUpdateInput, Page } from "@et/contracts"
import {
  employeeInputSchema,
  employeeUpdateInputSchema,
} from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api, json } from "@/lib/api"
import { type ListQuery, listQueryString } from "@/lib/table-search-params"

export type Employee = {
  id: string
  employeeNumber: string
  sectionId: string | null
  sectionName: string | null
  departmentId: string | null
  departmentName: string | null
  name: string
  email: string
  createdAt: string
  updatedAt: string
}
export type CreateEmployeeInput = EmployeeInput

export async function listEmployees(
  query: ListQuery = { page: 1, perPage: 100 }
): Promise<Page<Employee>> {
  return api<Page<Employee>>(`/api/v1/employees?${listQueryString(query)}`)
}

export async function getEmployee(id: string): Promise<Employee> {
  return api<Employee>(`/api/v1/employees/${encodeURIComponent(id)}`)
}

export async function createEmployee(input: EmployeeInput): Promise<Employee> {
  return api<Employee>(
    "/api/v1/employees",
    json("POST", employeeInputSchema.parse(input))
  )
}

export async function updateEmployee(
  id: string,
  input: EmployeeUpdateInput
): Promise<Employee> {
  return api<Employee>(
    `/api/v1/employees/${encodeURIComponent(id)}`,
    json("PATCH", employeeUpdateInputSchema.parse(input))
  )
}

export const employeesQueryOptions = queryOptions({
  queryKey: ["employees", { page: 1, perPage: 100 }] as const,
  queryFn: async () => (await listEmployees()).items,
})
export const employeePageQueryOptions = (query: ListQuery) =>
  queryOptions({
    queryKey: ["employees", "page", query] as const,
    queryFn: () => listEmployees(query),
  })
export const employeeQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["employees", id] as const,
    queryFn: () => getEmployee(id),
  })
