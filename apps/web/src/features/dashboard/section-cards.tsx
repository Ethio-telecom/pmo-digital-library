import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useAppAbility } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import { dashboardQueryOptions } from "./dashboard-api"

function formatCount(value: number | undefined) {
  if (value == null) {
    return "—"
  }

  return value.toLocaleString("en-US")
}

function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return count === 1 ? singular : plural
}

export function SectionCards() {
  const { t, language } = useI18n()
  const number = (value: number) =>
    value.toLocaleString(language === "am" ? "am-ET" : "en-US")
  const ability = useAppAbility()
  const canReadProjects = ability.can("read", "Project")
  const canReadTasks = ability.can("read", "Task")

  const summary = useQuery(dashboardQueryOptions)
  const stats = summary.data?.stats ?? {
    projectCount: 0,
    projectsThisMonth: 0,
    taggedProjectCount: 0,
    taskCount: 0,
    openTaskCount: 0,
    todoCount: 0,
    inProgressCount: 0,
    doneCount: 0,
    highPriorityOpenCount: 0,
    overdueCount: 0,
    completionPercent: 0,
  }
  const projectsPending = summary.isPending
  const tasksPending = summary.isPending

  return (
    <div className="grid grid-cols-1 gap-4 px-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs lg:px-6 @xl/main:grid-cols-2 @5xl/main:grid-cols-4 dark:*:data-[slot=card]:bg-card">
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("Projects")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {projectsPending ? "—" : formatCount(stats.projectCount)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              {stats.projectsThisMonth > 0 ? (
                <TrendingUpIcon />
              ) : (
                <TrendingDownIcon />
              )}
              {projectsPending
                ? "—"
                : `${stats.projectsThisMonth > 0 ? "+" : ""}${number(stats.projectsThisMonth)} ${t("this month")}`}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {stats.projectCount === 0
              ? t("No projects yet")
              : language === "am"
                ? `${number(stats.taggedProjectCount)} ${t("projects tagged")}`
                : `${stats.taggedProjectCount} ${pluralize(stats.taggedProjectCount, "project")} tagged`}
          </div>
          <div className="text-muted-foreground">
            {canReadProjects ? (
              <Link to="/projects" className="hover:text-foreground">
                {t("View all projects")}
              </Link>
            ) : (
              t("Workspace projects")
            )}
          </div>
        </CardFooter>
      </Card>
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("Open tasks")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {tasksPending ? "—" : formatCount(stats.openTaskCount)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              {stats.highPriorityOpenCount > 0 ? (
                <TrendingDownIcon />
              ) : (
                <TrendingUpIcon />
              )}
              {tasksPending
                ? "—"
                : `${number(stats.highPriorityOpenCount)} ${t("high priority")}`}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {stats.openTaskCount === 0
              ? t("Nothing waiting in the queue")
              : `${number(stats.todoCount)} ${t("to do")} · ${number(stats.inProgressCount)} ${t("in progress")}`}
          </div>
          <div className="text-muted-foreground">
            {canReadTasks ? (
              <Link to="/tasks" className="hover:text-foreground">
                {t("View all tasks")}
              </Link>
            ) : (
              t("Active work across projects")
            )}
          </div>
        </CardFooter>
      </Card>
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("Overdue")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {tasksPending ? "—" : formatCount(stats.overdueCount)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              {stats.overdueCount > 0 ? (
                <TrendingDownIcon />
              ) : (
                <TrendingUpIcon />
              )}
              {tasksPending
                ? "—"
                : stats.overdueCount > 0
                  ? t("Needs attention")
                  : t("On schedule")}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {stats.overdueCount === 0
              ? t("No open tasks are past due")
              : language === "am"
                ? `${number(stats.overdueCount)} ${t("tasks past due")}`
                : `${stats.overdueCount} ${pluralize(stats.overdueCount, "task")} past due`}
          </div>
          <div className="text-muted-foreground">
            {t("Open tasks with a due date before today")}
          </div>
        </CardFooter>
      </Card>
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("Completed")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {tasksPending ? "—" : `${stats.completionPercent}%`}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              {stats.completionPercent > 0 ? (
                <TrendingUpIcon />
              ) : (
                <TrendingDownIcon />
              )}
              {tasksPending
                ? "—"
                : language === "am"
                  ? `${number(stats.doneCount)} ${t("tasks done")}`
                  : `${formatCount(stats.doneCount)} ${pluralize(stats.doneCount, "task")} done`}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {stats.taskCount === 0
              ? t("No tasks to measure yet")
              : language === "am"
                ? `${number(stats.doneCount)} ${t("of")} ${number(stats.taskCount)} ${t("tasks finished")}`
                : `${stats.doneCount} of ${stats.taskCount} ${pluralize(stats.taskCount, "task")} finished`}
          </div>
          <div className="text-muted-foreground">
            {t("Completion rate across the workspace")}
          </div>
        </CardFooter>
      </Card>
    </div>
  )
}
