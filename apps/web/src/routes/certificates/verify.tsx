import { createFileRoute } from "@tanstack/react-router"

import { CertificateVerifyForm } from "@/features/certificates"

/**
 * Public certificate verification, outside the authenticated app shell so
 * "anyone can verify" holds (CRT-006). The form queries the anonymous endpoint
 * on submit.
 */
export const Route = createFileRoute("/certificates/verify")({
  component: VerifyPage,
})

function VerifyPage() {
  return (
    <main className="flex min-h-svh items-start justify-center bg-background">
      <CertificateVerifyForm />
    </main>
  )
}
