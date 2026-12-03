import { queryOptions } from "@tanstack/react-query"
import { api } from "@/lib/api"
import { listQueryString, type ListQuery } from "@/lib/table-search-params"

export type LibraryDocumentSummary = {
  id: string
  title: string
  description: string | null
  author: string | null
  categoryId: string
  subcategoryId: string | null
  issuingDepartmentId: string | null
  publicationDate: string | null
  expirationDate: string | null
  language: string | null
  isFeatured: boolean
  isImportant: boolean
  tags: string[]
  versions: Array<{
    id: string
    versionNumber: string
    fileName: string
    mimeType: string
    sizeBytes: number
  }>
}

export type LibraryDocumentDetail = LibraryDocumentSummary & {
  allowedActions: { view: boolean; download: boolean }
  category?: { id: string; name: string } | null
  subcategory?: { id: string; name: string } | null
  issuingDepartment?: { id: string; name: string } | null
}

export async function listLibraryDocuments(
  query: ListQuery & { search?: string }
): Promise<{ items: LibraryDocumentSummary[]; total: number }> {
  return api(
    `/api/v1/library/documents?${listQueryString(query)}${query.search ? `&search=${encodeURIComponent(query.search)}` : ""}`
  )
}

export const libraryDocumentsQueryOptions = (
  query: ListQuery & { search?: string }
) =>
  queryOptions({
    queryKey: ["library-documents", query],
    queryFn: () => listLibraryDocuments(query),
  })

export async function getLibraryDocument(
  id: string
): Promise<LibraryDocumentDetail> {
  return api(
    `/api/v1/library/documents/${encodeURIComponent(id)}`
  )
}

export const libraryDocumentQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["library-document", id],
    queryFn: () => getLibraryDocument(id),
  })
