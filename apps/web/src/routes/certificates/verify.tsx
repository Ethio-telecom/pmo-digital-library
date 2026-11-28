import { createFileRoute } from "@tanstack/react-router"

import { CertificateVerifyForm } from "@/features/certificates"

/**
 * Public certificate verification, outside the authenticated app shell so
 * "anyone can verify" holds (CRT-006). The form queries the anonymous endpoint
 * on submit; a `?code=` search param prefills it so a shared link verifies
 * immediately.
 */
export const Route = createFileRoute("/certificates/verify")({
  validateSearch: (search: Record<string, unknown>): { code?: string } => ({
    code:
      typeof search.code === "string" && search.code.length > 0
        ? search.code
        : undefined,
  }),
  component: VerifyPage,
})

function VerifyPage() {
  const { code } = Route.useSearch()
  return (
    <main className="flex min-h-svh items-start justify-center bg-background">
      <CertificateVerifyForm initialCode={code} />
    </main>
  )
}
