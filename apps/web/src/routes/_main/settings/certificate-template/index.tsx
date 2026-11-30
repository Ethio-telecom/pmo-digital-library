import { createFileRoute } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { CanView, requirePageAbility } from "@/features/authz"
import {
  CertificateTemplateForm,
  certificateTemplateQueryOptions,
} from "@/features/certificates"

export const Route = createFileRoute("/_main/settings/certificate-template/")({
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "CertificateTemplate")
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(certificateTemplateQueryOptions),
  errorComponent: RouteError,
  component: CertificateTemplatePage,
})

function CertificateTemplatePage() {
  return (
    <CanView a="CertificateTemplate">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="Certificate template"
          subtitle="Organization defaults for issued certificate PDFs."
        />
        <CertificateTemplateForm />
      </div>
    </CanView>
  )
}
