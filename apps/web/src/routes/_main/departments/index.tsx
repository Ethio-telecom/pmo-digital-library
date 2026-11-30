import { createFileRoute } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { CanView, requirePageAbility } from "@/features/authz"
import {
  DepartmentsTable,
  departmentPageQueryOptions,
  departmentTableSearch,
} from "@/features/departments"

export const Route = createFileRoute("/_main/departments/")({
  validateSearch: departmentTableSearch.validateSearch,
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Department")
  },
  loaderDeps: ({ search }) => departmentTableSearch.toQuery(search),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(departmentPageQueryOptions(deps)),
  errorComponent: RouteError,
  component: DepartmentsPage,
})

function DepartmentsPage() {
  return (
    <CanView a="Department">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="Departments"
          subtitle="Organize employees into departments and assign managers."
        />
        <DepartmentsTable />
      </div>
    </CanView>
  )
}
