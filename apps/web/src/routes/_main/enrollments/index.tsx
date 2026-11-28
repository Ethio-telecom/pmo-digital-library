import { createFileRoute } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { CanView, requirePageAbility } from "@/features/authz"
import {
  EnrollmentsTable,
  enrollmentPageQueryOptions,
} from "@/features/enrollments"
import { enrollmentTableSearch } from "@/features/enrollments/enrollments-table-columns"

export const Route = createFileRoute("/_main/enrollments/")({
  validateSearch: enrollmentTableSearch.validateSearch,
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Enrollment")
  },
  loaderDeps: ({ search }) => enrollmentTableSearch.toQuery(search),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(enrollmentPageQueryOptions(deps)),
  errorComponent: RouteError,
  component: EnrollmentsPage,
})

function EnrollmentsPage() {
  return (
    <CanView a="Enrollment">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="Enrollments"
          subtitle="Enroll employees into published courses and track their progress."
        />
        <EnrollmentsTable />
      </div>
    </CanView>
  )
}
