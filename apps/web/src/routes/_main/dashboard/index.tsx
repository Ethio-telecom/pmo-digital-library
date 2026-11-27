import { createFileRoute } from "@tanstack/react-router"

import { RouteError } from "@/components/route-error"
import { DashboardPage } from "@/features/dashboard"
import { dashboardQueryOptions } from "@/features/dashboard/dashboard-api"

export const Route = createFileRoute("/_main/dashboard/")({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(dashboardQueryOptions),
  errorComponent: RouteError,
  component: DashboardPage,
})
