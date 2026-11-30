import { useSuspenseQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { BookOpenIcon, GraduationCapIcon, ListFilterIcon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ENROLLMENT_STATUS_LABELS,
  type LearnerCourseSummary,
  myCoursesQueryOptions,
} from "@/features/enrollments"
import { useI18n } from "@/features/i18n/i18n-provider"

export function ProgressBar({ percent }: { percent: number }) {
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full bg-primary transition-all"
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}

type StatusFilter = "all" | "in-progress" | "pending" | "completed"

const isCompleted = (enrollment: LearnerCourseSummary) =>
  enrollment.status === "completed" || enrollment.progress.completed
const isPending = (enrollment: LearnerCourseSummary) =>
  enrollment.status === "pending_approval"
const isInProgress = (enrollment: LearnerCourseSummary) =>
  enrollment.status === "active" && !isCompleted(enrollment)

/**
 * My Learning: the learner's enrolled courses as Docebo-style cards with a
 * progress bar, status badge, and a primary Continue/Review action, plus
 * Moodle-style status filter chips that narrow the list client-side.
 */
export function LearningHome({
  filter: filterProp,
  onFilterChange,
}: {
  filter?: StatusFilter
  onFilterChange?: (filter: StatusFilter) => void
} = {}) {
  const { data: enrollments } = useSuspenseQuery(myCoursesQueryOptions)
  const { t } = useI18n()
  const [internalFilter, setInternalFilter] = useState<StatusFilter>("all")
  const filter = filterProp ?? internalFilter
  const setFilter = onFilterChange ?? setInternalFilter

  if (enrollments.length === 0) {
    return (
      <EmptyState
        icon={GraduationCapIcon}
        title="No Courses Yet"
        description="You are not enrolled in any courses yet. Browse the catalog to join an open course."
      />
    )
  }

  const counts: Record<StatusFilter, number> = {
    all: enrollments.length,
    "in-progress": enrollments.filter(isInProgress).length,
    pending: enrollments.filter(isPending).length,
    completed: enrollments.filter(isCompleted).length,
  }

  const visible = enrollments.filter((enrollment) => {
    if (filter === "completed") return isCompleted(enrollment)
    if (filter === "pending") return isPending(enrollment)
    if (filter === "in-progress") return isInProgress(enrollment)
    return true
  })

  const filters: { id: StatusFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "in-progress", label: "In progress" },
    { id: "pending", label: "Pending" },
    { id: "completed", label: "Completed" },
  ]

  return (
    <div className="flex flex-col gap-4 px-4 lg:px-6">
      <fieldset className="m-0 flex flex-wrap items-center gap-2 border-0 p-0">
        <legend className="sr-only">{t("Filter courses by status")}</legend>
        {filters.map(({ id, label }) => {
          const active = filter === id
          return (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={active ? "default" : "outline"}
              className="rounded-full"
              aria-pressed={active}
              onClick={() => setFilter(id)}
            >
              {t(label)}
              <span className="ml-1 tabular-nums opacity-70">{counts[id]}</span>
            </Button>
          )
        })}
      </fieldset>

      {visible.length === 0 ? (
        <EmptyState
          icon={ListFilterIcon}
          title="No courses match this filter"
          description="Try a different status filter to see your courses."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((enrollment) => (
            <LearnerCourseCard key={enrollment.id} enrollment={enrollment} />
          ))}
        </div>
      )}
    </div>
  )
}

function statusBadgeClass(status: LearnerCourseSummary["status"]) {
  switch (status) {
    case "completed":
      return "text-emerald-600 dark:text-emerald-400"
    case "pending_approval":
      return "text-amber-700 dark:text-amber-400"
    case "rejected":
      return "text-destructive"
    default:
      return "text-sky-600 dark:text-sky-400"
  }
}

function LearnerCourseCard({
  enrollment,
}: {
  enrollment: LearnerCourseSummary
}) {
  const { t } = useI18n()
  const { course, progress, status } = enrollment
  const completed = status === "completed" || progress.completed
  const pending = status === "pending_approval"
  const canOpen = status === "active" || status === "completed"

  return (
    <Card className="h-full justify-between">
      <CardHeader>
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <BookOpenIcon className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <CardTitle className="truncate">{course.title}</CardTitle>
            <span className="truncate text-xs font-medium tracking-wide text-muted-foreground uppercase tabular-nums">
              {course.code}
            </span>
          </div>
        </div>
        <CardAction>
          <Badge variant="outline" className={statusBadgeClass(status)}>
            {t(ENROLLMENT_STATUS_LABELS[status])}
          </Badge>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-1.5">
        {pending ? (
          <p className="text-sm text-muted-foreground">
            {t("Waiting for a manager to approve your request.")}
          </p>
        ) : (
          <>
            <ProgressBar percent={progress.percent} />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {progress.completedLessons}/{progress.totalLessons}{" "}
                {t("lessons")}
              </span>
              <span className="tabular-nums">{progress.percent}%</span>
            </div>
          </>
        )}
      </CardContent>

      <CardFooter>
        {canOpen ? (
          <Link
            to="/learning/$courseId"
            params={{ courseId: course.id }}
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            {completed ? t("Review Course") : t("Continue Course")}
          </Link>
        ) : (
          <Button size="sm" variant="outline" disabled>
            {pending ? t("Pending approval") : t("Unavailable")}
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}
