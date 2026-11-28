import { PageHeader } from "@/components/page-header"
import { ChartAreaInteractive } from "@/features/dashboard/chart-area-interactive"
import { DashboardBreakdownCharts } from "@/features/dashboard/dashboard-breakdown-charts"
import { SectionCards } from "@/features/dashboard/section-cards"

export function DashboardPage() {
  return (
    <div className="flex flex-col gap-4 pt-2 pb-4 md:gap-6 md:pt-3 md:pb-6">
      <PageHeader
        title="Dashboard"
        subtitle="Overview of courses, enrollments, certificates, and recent learning activity."
      />
      <SectionCards />
      <div className="px-4 lg:px-6">
        <ChartAreaInteractive />
      </div>
      <DashboardBreakdownCharts />
    </div>
  )
}
