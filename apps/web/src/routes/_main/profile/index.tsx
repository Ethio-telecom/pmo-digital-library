import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { requirePageAbility, useCurrentUserId } from "@/features/authz"
import { employeeQueryOptions } from "@/features/employees"
import { formatRecordDate } from "@/lib/format"

export const Route = createFileRoute("/_main/profile/")({
  beforeLoad: ({ context }) => {
    // Any actor able to read employee records (a learner reads their own; an
    // administrator reads all) may open the profile page.
    requirePageAbility(context.rules, "read", "Employee")
  },
  errorComponent: RouteError,
  component: ProfilePage,
})

function ProfilePage() {
  const userId = useCurrentUserId()
  return (
    <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
      <PageHeader
        title="My Profile"
        subtitle="Your employee profile and training identity."
      />
      <ProfileDetails employeeId={userId ?? ""} />
    </div>
  )
}

function ProfileDetails({ employeeId }: { employeeId: string }) {
  const { data: employee, isError } = useQuery({
    ...employeeQueryOptions(employeeId),
    enabled: employeeId !== "",
  })

  if (!employeeId || isError) {
    return <ProfileUnavailable />
  }

  if (!employee) {
    return (
      <div className="max-w-2xl px-4 lg:px-6">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    )
  }

  return (
    <div className="max-w-2xl px-4 lg:px-6">
      <dl className="divide-y rounded-lg border">
        <ProfileRow label="Employee number" value={employee.employeeNumber} />
        <ProfileRow label="Name" value={employee.name} />
        <ProfileRow label="Email" value={employee.email} />
        <ProfileRow
          label="Joined"
          value={formatRecordDate(employee.createdAt)}
        />
      </dl>
    </div>
  )
}

function ProfileRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  )
}

function ProfileUnavailable() {
  return (
    <div className="max-w-2xl px-4 lg:px-6">
      <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
        No employee profile is linked to your account yet.
      </p>
    </div>
  )
}
