import { useQuery } from "@tanstack/react-query"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { ChartConfig } from "@/components/ui/chart"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { useI18n } from "@/features/i18n/i18n-provider"
import type { DashboardSummary } from "./dashboard-api"
import { dashboardQueryOptions } from "./dashboard-api"

const topCoursesBarConfig = {
  enrollments: {
    label: "Enrollments",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig

const statusPieConfig = {
  active: {
    label: "Active",
    color: "var(--chart-2)",
  },
  completed: {
    label: "Completed",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig

function truncateLabel(value: string, max = 18) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

function TopCoursesChart({
  data,
}: Readonly<{
  data: DashboardSummary["topCourses"]
}>) {
  const { t } = useI18n()
  const total = data.reduce((sum, row) => sum + row.enrollments, 0)

  return (
    <Card className="@container/card">
      <CardHeader>
        <CardTitle>{t("Top courses")}</CardTitle>
        <CardDescription>
          {total === 0
            ? t("No enrollments to compare yet")
            : t("Most enrolled courses across the catalog")}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-2 pt-2 sm:px-6">
        {data.length === 0 ? (
          <p className="flex h-62.5 items-center justify-center text-sm text-muted-foreground">
            {t("No enrollments to compare yet")}
          </p>
        ) : (
          <ChartContainer
            config={{
              enrollments: {
                ...topCoursesBarConfig.enrollments,
                label: t("Enrollments"),
              },
            }}
            className="aspect-auto h-62.5 w-full"
          >
            <BarChart data={data} margin={{ left: 4, right: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="title"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tickFormatter={(value) =>
                  truncateLabel(typeof value === "string" ? value : "", 12)
                }
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                width={28}
              />
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent indicator="dot" />}
              />
              <Bar
                dataKey="enrollments"
                fill="var(--color-enrollments)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}

function EnrollmentStatusChart({
  data,
}: Readonly<{
  data: DashboardSummary["enrollmentStatus"]
}>) {
  const { t, language } = useI18n()
  const total = data.reduce((sum, row) => sum + row.count, 0)
  const slices = data.map((row) => ({
    ...row,
    fill: `var(--color-${row.status})`,
  }))

  return (
    <Card className="@container/card">
      <CardHeader>
        <CardTitle>{t("Enrollment status")}</CardTitle>
        <CardDescription>
          {total === 0
            ? t("No enrollments to measure yet")
            : language === "am"
              ? `${total.toLocaleString("am-ET")} ${t("enrollments by status")}`
              : `${total.toLocaleString("en-US")} ${total === 1 ? "enrollment" : "enrollments"} by status`}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-2 pt-2 sm:px-6">
        {total === 0 ? (
          <p className="flex h-62.5 items-center justify-center text-sm text-muted-foreground">
            {t("No enrollments to compare yet")}
          </p>
        ) : (
          <ChartContainer
            config={{
              active: { ...statusPieConfig.active, label: t("Active") },
              completed: {
                ...statusPieConfig.completed,
                label: t("Completed"),
              },
            }}
            className="mx-auto aspect-auto h-62.5 w-full"
          >
            <PieChart>
              <ChartTooltip
                content={<ChartTooltipContent hideLabel nameKey="status" />}
              />
              <Pie
                data={slices}
                dataKey="count"
                nameKey="status"
                innerRadius={58}
                strokeWidth={4}
              />
              <ChartLegend content={<ChartLegendContent nameKey="status" />} />
            </PieChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}

export function DashboardBreakdownCharts() {
  const summary = useQuery(dashboardQueryOptions)

  return (
    <div className="grid grid-cols-1 gap-4 px-4 lg:grid-cols-3 lg:px-6">
      <div className="lg:col-span-2">
        <TopCoursesChart data={summary.data?.topCourses ?? []} />
      </div>
      <div className="lg:col-span-1">
        <EnrollmentStatusChart data={summary.data?.enrollmentStatus ?? []} />
      </div>
    </div>
  )
}
