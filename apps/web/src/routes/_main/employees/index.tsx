import { createFileRoute } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { CanView, requirePageAbility } from "@/features/authz"
import { EmployeesTable, employeePageQueryOptions } from "@/features/employees"
import { employeeTableSearch } from "@/features/employees/employees-table-columns"

export const Route = createFileRoute("/_main/employees/")({
  validateSearch: employeeTableSearch.validateSearch,
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Employee")
  },
  loaderDeps: ({ search }) => employeeTableSearch.toQuery(search),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(employeePageQueryOptions(deps)),
  errorComponent: RouteError,
  component: EmployeesPage,
})

function EmployeesPage() {
  return (
    <CanView a="Employee">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="Employees"
          subtitle="Manage employee profiles and their training identities."
        />
        <EmployeesTable />
      </div>
    </CanView>
  )
}
