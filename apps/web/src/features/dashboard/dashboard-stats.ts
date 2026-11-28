export type DashboardStats = {
  courseCount: number
  publishedCourseCount: number
  employeeCount: number
  enrollmentCount: number
  activeEnrollmentCount: number
  completedEnrollmentCount: number
  completionPercent: number
  certificateCount: number
}

export type DashboardChartRange = "7d" | "30d" | "90d"
