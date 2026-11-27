import { randomBytes } from "node:crypto"
import { certificate, type DatabaseTransaction } from "@et/db"

/** A human-readable, high-entropy certificate identifier, e.g. `LMS-2026-9F3A1C4B7D`. */
export function generateCertificateNumber(issuedAt: Date) {
  const year = issuedAt.getUTCFullYear()
  const suffix = randomBytes(5).toString("hex").toUpperCase()
  return `LMS-${year}-${suffix}`
}

/** An opaque, high-entropy lookup key for public verification (CRT-006). */
export function generateVerificationCode() {
  return randomBytes(24).toString("base64url")
}

/**
 * Inserts the certificate for a just-completed enrollment inside the caller's
 * transaction (CRT-001/CRT-003/CRT-004). `certificate.enrollmentId` is UNIQUE,
 * so a repeated call can never issue a second certificate for an enrollment;
 * the caller only reaches this path once because completion flips the
 * enrollment to `completed` in the same transaction.
 */
export async function insertCertificate(
  tx: DatabaseTransaction,
  params: {
    enrollmentId: string
    employeeId: string
    courseId: string
    issuedAt: Date
  }
) {
  const [row] = await tx
    .insert(certificate)
    .values({
      id: crypto.randomUUID(),
      enrollmentId: params.enrollmentId,
      employeeId: params.employeeId,
      courseId: params.courseId,
      certificateNumber: generateCertificateNumber(params.issuedAt),
      verificationCode: generateVerificationCode(),
      status: "issued",
      issuedAt: params.issuedAt,
    })
    .returning()

  if (!row) {
    throw new Error("Unable to issue certificate")
  }

  return row
}
