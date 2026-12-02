import { createFileRoute } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { CanView, requirePageAbility } from "@/features/authz"
import {
  OrganizationSettingsForm,
  organizationSettingsQueryOptions,
} from "@/features/organization-settings"

export const Route = createFileRoute("/_main/settings/organization/")({
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "OrganizationSettings")
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(organizationSettingsQueryOptions),
  errorComponent: RouteError,
  component: OrganizationSettingsPage,
})

function OrganizationSettingsPage() {
  return (
    <CanView a="OrganizationSettings">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="Organization settings"
          subtitle="Defaults for product notifications such as assignment deadline reminders."
        />
        <OrganizationSettingsForm />
      </div>
    </CanView>
  )
}
