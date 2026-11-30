import type { Page, SectionInput, SectionUpdateInput } from "@et/contracts"
import { sectionInputSchema, sectionUpdateInputSchema } from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api, json } from "@/lib/api"
import { type ListQuery, listQueryString } from "@/lib/table-search-params"

export type Section = {
  id: string
  departmentId: string
  departmentName: string | null
  name: string
  managerId: string | null
  managerEmployeeNumber: string | null
  managerName: string | null
  managerEmail: string | null
  createdAt: string
  updatedAt: string
}

export type SectionListQuery = ListQuery & {
  departmentId?: string
}

function sectionListQueryString(query: SectionListQuery) {
  const params = new URLSearchParams(listQueryString(query))
  if (query.departmentId) params.set("departmentId", query.departmentId)
  return params.toString()
}

export async function listSections(
  query: SectionListQuery = { page: 1, perPage: 100 }
): Promise<Page<Section>> {
  return api<Page<Section>>(
    `/api/v1/sections?${sectionListQueryString(query)}`
  )
}

export async function getSection(id: string): Promise<Section> {
  return api<Section>(`/api/v1/sections/${encodeURIComponent(id)}`)
}

export async function createSection(input: SectionInput): Promise<Section> {
  return api<Section>(
    "/api/v1/sections",
    json("POST", sectionInputSchema.parse(input))
  )
}

export async function updateSection(
  id: string,
  input: SectionUpdateInput
): Promise<Section> {
  return api<Section>(
    `/api/v1/sections/${encodeURIComponent(id)}`,
    json("PATCH", sectionUpdateInputSchema.parse(input))
  )
}

export const sectionsQueryOptions = (departmentId?: string) =>
  queryOptions({
    queryKey: ["sections", { page: 1, perPage: 100, departmentId }] as const,
    queryFn: async () =>
      (await listSections({ page: 1, perPage: 100, departmentId })).items,
  })

export const sectionPageQueryOptions = (query: SectionListQuery) =>
  queryOptions({
    queryKey: ["sections", "page", query] as const,
    queryFn: () => listSections(query),
  })

export const sectionQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["sections", id] as const,
    queryFn: () => getSection(id),
  })
