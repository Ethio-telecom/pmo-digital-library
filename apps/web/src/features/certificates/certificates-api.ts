import type { Page } from "@et/contracts"
import {
  CERTIFICATE_STATUS_LABELS,
  type CERTIFICATE_STATUSES,
} from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api } from "@/lib/api"
import { type ListQuery, listQueryString } from "@/lib/table-search-params"

export { CERTIFICATE_STATUS_LABELS }
export type CertificateStatus = (typeof CERTIFICATE_STATUSES)[number]

export type Certificate = {
  id: string
  enrollmentId: string
  employeeId: string
  courseId: string
  certificateNumber: string
  verificationCode: string
  status: CertificateStatus
  issuedAt: string
  revokedAt: string | null
  createdAt: string
  updatedAt: string
  employeeNumber: string
  employeeName: string
  courseCode: string
  courseTitle: string
}

/** The public, non-sensitive projection returned by the verification lookup. */
export type CertificateVerification = {
  valid: boolean
  certificateNumber: string
  learnerName: string
  courseTitle: string
  issuedAt: string
  status: CertificateStatus
}

export async function listCertificates(
  query: ListQuery = { page: 1, perPage: 20 }
): Promise<Page<Certificate>> {
  return api<Page<Certificate>>(
    `/api/v1/certificates?${listQueryString(query)}`
  )
}

/** Public lookup by opaque code; an unknown code rejects with an `ApiError` 404. */
export async function verifyCertificate(
  code: string
): Promise<CertificateVerification> {
  return api<CertificateVerification>(
    `/api/v1/certificates/verify/${encodeURIComponent(code)}`
  )
}

export const certificatePageQueryOptions = (query: ListQuery) =>
  queryOptions({
    queryKey: ["certificates", "page", query] as const,
    queryFn: () => listCertificates(query),
  })

export const certificateVerifyQueryOptions = (code: string) =>
  queryOptions({
    queryKey: ["certificates", "verify", code] as const,
    queryFn: () => verifyCertificate(code),
    retry: false,
  })

export async function getCertificatePdfUrl(
  certificateId: string
): Promise<{ url: string }> {
  return api<{ url: string }>(
    `/api/v1/certificates/${encodeURIComponent(certificateId)}/pdf`
  )
}
