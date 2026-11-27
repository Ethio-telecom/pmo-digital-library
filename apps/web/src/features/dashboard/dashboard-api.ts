import { queryOptions } from "@tanstack/react-query"

import { api } from "@/lib/api"
import type { DashboardStats } from "./dashboard-stats"

export type DashboardSummary = {
  stats: DashboardStats
  daily: Array<{ date: string; projects: number; tasks: number }>
  priorities: Array<{ priority: "low" | "medium" | "high"; count: number }>
  assignees: Array<{ assignee: string; onSchedule: number; overdue: number }>
}

export const dashboardQueryOptions = queryOptions({
  queryKey: ["dashboard"] as const,
  queryFn: () => api<DashboardSummary>("/api/v1/dashboard"),
})
