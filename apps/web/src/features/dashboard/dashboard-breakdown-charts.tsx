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
import { TASK_PRIORITY_LABELS } from "@/features/tasks"
import type { DashboardSummary } from "./dashboard-api"
import { dashboardQueryOptions } from "./dashboard-api"

const assigneeBarConfig = {
  onSchedule: {
    label: "On schedule",
    color: "var(--chart-2)",
  },
  overdue: {
    label: "Overdue",
    color: "var(--chart-5)",
  },
} satisfies ChartConfig

const priorityPieConfig = {
  high: {
    label: TASK_PRIORITY_LABELS.high,
    color: "var(--chart-5)",
  },
  medium: {
    label: TASK_PRIORITY_LABELS.medium,
    color: "var(--chart-3)",
  },
  low: {
    label: TASK_PRIORITY_LABELS.low,
    color: "var(--chart-1)",
  },
} satisfies ChartConfig

function truncateLabel(value: string, max = 18) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

function AssigneeWorkloadChart({
  data,
}: {
  data: DashboardSummary["assignees"]
}) {
  const { t } = useI18n()
  const openCount = data.reduce(
    (total, row) => total + row.onSchedule + row.overdue,
    0
  )

  return (
    <Card className="@container/card">
      <CardHeader>
        <CardTitle>{t("Open work by assignee")}</CardTitle>
        <CardDescription>
          {openCount === 0
            ? t("No open tasks to compare yet")
            : t("On-schedule vs overdue tasks still in progress")}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-2 pt-2 sm:px-6">
        {data.length === 0 ? (
          <p className="flex h-[250px] items-center justify-center text-sm text-muted-foreground">
            {t("No open tasks to compare yet")}
          </p>
        ) : (
          <ChartContainer
            config={{
              onSchedule: {
                ...assigneeBarConfig.onSchedule,
                label: t("On schedule"),
              },
              overdue: { ...assigneeBarConfig.overdue, label: t("Overdue") },
            }}
            className="aspect-auto h-[250px] w-full"
          >
            <BarChart data={data} margin={{ left: 4, right: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="assignee"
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
              <ChartLegend content={<ChartLegendContent />} />
              <Bar
                dataKey="onSchedule"
                fill="var(--color-onSchedule)"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="overdue"
                fill="var(--color-overdue)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}

function TaskPriorityChart({ data }: { data: DashboardSummary["priorities"] }) {
  const { t, language } = useI18n()
  const total = data.reduce((sum, row) => sum + row.count, 0)
  const slices = data.map((row) => ({
    ...row,
    fill: `var(--color-${row.priority})`,
  }))

  return (
    <Card className="@container/card">
      <CardHeader>
        <CardTitle>{t("Priority mix")}</CardTitle>
        <CardDescription>
          {total === 0
            ? t("No tasks to measure yet")
            : language === "am"
              ? `${total.toLocaleString("am-ET")} ${t("tasks by urgency")}`
              : `${total.toLocaleString("en-US")} ${total === 1 ? "task" : "tasks"} by urgency`}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-2 pt-2 sm:px-6">
        {slices.length === 0 ? (
          <p className="flex h-[250px] items-center justify-center text-sm text-muted-foreground">
            {t("No tasks to compare yet")}
          </p>
        ) : (
          <ChartContainer
            config={{
              high: { ...priorityPieConfig.high, label: t("High") },
              medium: { ...priorityPieConfig.medium, label: t("Medium") },
              low: { ...priorityPieConfig.low, label: t("Low") },
            }}
            className="mx-auto aspect-auto h-[250px] w-full"
          >
            <PieChart>
              <ChartTooltip
                content={<ChartTooltipContent hideLabel nameKey="priority" />}
              />
              <Pie
                data={slices}
                dataKey="count"
                nameKey="priority"
                innerRadius={58}
                strokeWidth={4}
              />
              <ChartLegend
                content={<ChartLegendContent nameKey="priority" />}
              />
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
        <AssigneeWorkloadChart data={summary.data?.assignees ?? []} />
      </div>
      <div className="lg:col-span-1">
        <TaskPriorityChart data={summary.data?.priorities ?? []} />
      </div>
    </div>
  )
}
