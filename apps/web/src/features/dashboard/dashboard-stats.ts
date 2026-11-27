export type DashboardStats = {
  projectCount: number
  projectsThisMonth: number
  taggedProjectCount: number
  taskCount: number
  openTaskCount: number
  todoCount: number
  inProgressCount: number
  doneCount: number
  highPriorityOpenCount: number
  overdueCount: number
  completionPercent: number
}

export type DashboardChartRange = "7d" | "30d" | "90d"
