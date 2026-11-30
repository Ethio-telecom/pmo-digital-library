import {
  CERTIFICATE_LOGO_ALLOWED_MIME,
  CERTIFICATE_LOGO_MAX_BYTES,
  certificateTemplateInputSchema,
  type CertificateTemplateInput,
} from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api, json } from "@/lib/api"

export type CertificateTemplate = {
  id: string
  title: string
  issuerName: string
  logoObjectKey: string | null
  updatedAt: string
}

export type CertificateLogoUploadUrl = { uploadUrl: string; objectKey: string }

export async function getCertificateTemplate(): Promise<CertificateTemplate> {
  return api<CertificateTemplate>("/api/v1/certificate-template")
}

export async function updateCertificateTemplate(
  input: CertificateTemplateInput
): Promise<CertificateTemplate> {
  return api<CertificateTemplate>(
    "/api/v1/certificate-template",
    json("PUT", input)
  )
}

export async function createCertificateLogoUploadUrl(input: {
  filename: string
  contentType: string
  sizeBytes: number
}): Promise<CertificateLogoUploadUrl> {
  return api<CertificateLogoUploadUrl>(
    "/api/v1/certificate-template/logo/upload-url",
    json("POST", input)
  )
}

/** Presigns, PUTs bytes, and returns the object key for a template logo. */
export async function uploadCertificateLogo(file: File): Promise<string> {
  const contentType = file.type
  if (
    !CERTIFICATE_LOGO_ALLOWED_MIME.includes(
      contentType as (typeof CERTIFICATE_LOGO_ALLOWED_MIME)[number]
    )
  ) {
    throw new Error(
      `Logo must be ${CERTIFICATE_LOGO_ALLOWED_MIME.join(", ")}.`
    )
  }
  if (file.size > CERTIFICATE_LOGO_MAX_BYTES) {
    throw new Error(
      `Logo must be at most ${CERTIFICATE_LOGO_MAX_BYTES} bytes.`
    )
  }
  const presign = await createCertificateLogoUploadUrl({
    filename: file.name,
    contentType,
    sizeBytes: file.size,
  })
  const put = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  })
  if (!put.ok) throw new Error("Logo upload failed")
  return presign.objectKey
}

export { certificateTemplateInputSchema }
export type { CertificateTemplateInput }

export const certificateTemplateQueryOptions = queryOptions({
  queryKey: ["certificate-template"] as const,
  queryFn: () => getCertificateTemplate(),
})
