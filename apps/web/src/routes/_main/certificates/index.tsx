import { createFileRoute } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { CanView, requirePageAbility } from "@/features/authz"
import {
  CertificatesTable,
  certificatePageQueryOptions,
} from "@/features/certificates"
import { certificateTableSearch } from "@/features/certificates/certificates-table-columns"

export const Route = createFileRoute("/_main/certificates/")({
  validateSearch: certificateTableSearch.validateSearch,
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Certificate")
  },
  loaderDeps: ({ search }) => certificateTableSearch.toQuery(search),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(certificatePageQueryOptions(deps)),
  errorComponent: RouteError,
  component: CertificatesPage,
})

function CertificatesPage() {
  return (
    <CanView a="Certificate">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="Certificates"
          subtitle="Certificates issued on course completion. Anyone can verify one by its code."
        />
        <CertificatesTable />
      </div>
    </CanView>
  )
}
