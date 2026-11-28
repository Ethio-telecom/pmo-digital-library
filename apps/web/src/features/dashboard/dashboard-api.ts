import { queryOptions } from "@tanstack/react-query"

import { api } from "@/lib/api"
import type { DashboardStats } from "./dashboard-stats"

export type DashboardSummary = {
  stats: DashboardStats
  daily: Array<{ date: string; enrollments: number; certificates: number }>
  enrollmentStatus: Array<{ status: "active" | "completed"; count: number }>
  topCourses: Array<{ title: string; enrollments: number }>
}

export const dashboardQueryOptions = queryOptions({
  queryKey: ["dashboard"] as const,
  queryFn: () => api<DashboardSummary>("/api/v1/dashboard"),
})
