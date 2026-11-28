import { useQuery } from "@tanstack/react-query"
import * as React from "react"
import { Area, AreaChart, CartesianGrid, XAxis } from "recharts"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { ChartConfig } from "@/components/ui/chart"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useI18n } from "@/features/i18n/i18n-provider"
import { useIsMobile } from "@/hooks/use-mobile"
import { dashboardQueryOptions } from "./dashboard-api"
import type { DashboardChartRange } from "./dashboard-stats"

const chartConfig = {
  enrollments: {
    label: "Enrollments",
    color: "var(--chart-1)",
  },
  certificates: {
    label: "Certificates",
    color: "var(--chart-2)",
  },
} satisfies ChartConfig

const RANGE_LABELS: Record<DashboardChartRange, string> = {
  "90d": "Last 3 Months",
  "30d": "Last 30 Days",
  "7d": "Last 7 Days",
}

function isChartRange(value: string): value is DashboardChartRange {
  return value === "7d" || value === "30d" || value === "90d"
}

function formatChartDate(value: unknown, language: "en" | "am") {
  const raw = typeof value === "string" ? value : ""

  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return ""
  }

  return new Date(`${raw}T00:00:00`).toLocaleDateString(
    language === "am" ? "am-ET" : "en-US",
    {
      month: "short",
      day: "numeric",
    }
  )
}

export function ChartAreaInteractive() {
  const { t, language } = useI18n()
  const isMobile = useIsMobile()
  const [timeRange, setTimeRange] = React.useState<DashboardChartRange>("90d")
  const summary = useQuery(dashboardQueryOptions)

  React.useEffect(() => {
    if (isMobile) {
      setTimeRange("7d")
    }
  }, [isMobile])

  const chartData = (summary.data?.daily ?? []).slice(
    timeRange === "7d" ? -7 : timeRange === "30d" ? -30 : -90
  )

  const rangeLabel = t(RANGE_LABELS[timeRange])
  const createdCount = chartData.reduce(
    (total, point) => total + point.enrollments + point.certificates,
    0
  )

  return (
    <Card className="@container/card">
      <CardHeader>
        <CardTitle>{t("Learning activity")}</CardTitle>
        <CardDescription>
          <span className="hidden @[540px]/card:block">
            {language === "am"
              ? `${createdCount.toLocaleString("am-ET")} ${t("enrollments and certificates in")} ${rangeLabel}`
              : `${createdCount.toLocaleString("en-US")} enrollments and certificates ${rangeLabel.toLowerCase()}`}
          </span>
          <span className="@[540px]/card:hidden">{rangeLabel}</span>
        </CardDescription>
        <CardAction>
          <ToggleGroup
            multiple={false}
            value={[timeRange]}
            onValueChange={(value) => {
              const next = value[0]
              setTimeRange(next && isChartRange(next) ? next : "90d")
            }}
            variant="outline"
            className="hidden *:data-[slot=toggle-group-item]:px-4! @[767px]/card:flex"
          >
            <ToggleGroupItem value="90d">{t("Last 3 Months")}</ToggleGroupItem>
            <ToggleGroupItem value="30d">{t("Last 30 Days")}</ToggleGroupItem>
            <ToggleGroupItem value="7d">{t("Last 7 Days")}</ToggleGroupItem>
          </ToggleGroup>
          <Select
            value={timeRange}
            onValueChange={(value) => {
              if (value !== null && isChartRange(value)) {
                setTimeRange(value)
              }
            }}
          >
            <SelectTrigger
              className="flex w-40 **:data-[slot=select-value]:block **:data-[slot=select-value]:truncate @[767px]/card:hidden"
              size="sm"
              aria-label={t("Select A Value")}
            >
              <SelectValue placeholder={t("Last 3 Months")} />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="90d" className="rounded-lg">
                {t("Last 3 Months")}
              </SelectItem>
              <SelectItem value="30d" className="rounded-lg">
                {t("Last 30 Days")}
              </SelectItem>
              <SelectItem value="7d" className="rounded-lg">
                {t("Last 7 Days")}
              </SelectItem>
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent className="px-2 pt-4 sm:px-6 sm:pt-6">
        <ChartContainer
          config={{
            enrollments: {
              ...chartConfig.enrollments,
              label: t("Enrollments"),
            },
            certificates: {
              ...chartConfig.certificates,
              label: t("Certificates"),
            },
          }}
          className="aspect-auto h-62.5 w-full"
        >
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="fillEnrollments" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--color-enrollments)"
                  stopOpacity={1.0}
                />
                <stop
                  offset="95%"
                  stopColor="var(--color-enrollments)"
                  stopOpacity={0.1}
                />
              </linearGradient>
              <linearGradient id="fillCertificates" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--color-certificates)"
                  stopOpacity={0.8}
                />
                <stop
                  offset="95%"
                  stopColor="var(--color-certificates)"
                  stopOpacity={0.1}
                />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={32}
              tickFormatter={(value) => formatChartDate(value, language)}
            />
            <ChartTooltip
              cursor={false}
              content={
                <ChartTooltipContent
                  labelFormatter={(value) => formatChartDate(value, language)}
                  indicator="dot"
                />
              }
            />
            <Area
              dataKey="certificates"
              type="natural"
              fill="url(#fillCertificates)"
              stroke="var(--color-certificates)"
              stackId="a"
            />
            <Area
              dataKey="enrollments"
              type="natural"
              fill="url(#fillEnrollments)"
              stroke="var(--color-enrollments)"
              stackId="a"
            />
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}
