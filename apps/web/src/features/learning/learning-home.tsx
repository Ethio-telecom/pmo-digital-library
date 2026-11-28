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

type StatusFilter = "all" | "in-progress" | "completed"

const isCompleted = (enrollment: LearnerCourseSummary) =>
  enrollment.progress.completed

/**
 * My Learning: the learner's enrolled courses as Docebo-style cards with a
 * progress bar, status badge, and a primary Continue/Review action, plus
 * Moodle-style status filter chips that narrow the list client-side.
 */
export function LearningHome() {
  const { data: enrollments } = useSuspenseQuery(myCoursesQueryOptions)
  const { t } = useI18n()
  const [filter, setFilter] = useState<StatusFilter>("all")

  if (enrollments.length === 0) {
    return (
      <EmptyState
        icon={GraduationCapIcon}
        title="No Courses Yet"
        description="You are not enrolled in any courses yet. Your assigned courses will appear here."
      />
    )
  }

  const counts: Record<StatusFilter, number> = {
    all: enrollments.length,
    "in-progress": enrollments.filter((entry) => !isCompleted(entry)).length,
    completed: enrollments.filter(isCompleted).length,
  }

  const visible = enrollments.filter((enrollment) => {
    if (filter === "completed") return isCompleted(enrollment)
    if (filter === "in-progress") return !isCompleted(enrollment)
    return true
  })

  const filters: { id: StatusFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "in-progress", label: "In progress" },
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

function LearnerCourseCard({
  enrollment,
}: {
  enrollment: LearnerCourseSummary
}) {
  const { t } = useI18n()
  const { course, progress } = enrollment
  const completed = progress.completed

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
          {completed ? (
            <Badge
              variant="outline"
              className="text-emerald-600 dark:text-emerald-400"
            >
              {t("Completed")}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-sky-600 dark:text-sky-400">
              {t("Active")}
            </Badge>
          )}
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-1.5">
        <ProgressBar percent={progress.percent} />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {progress.completedLessons}/{progress.totalLessons} {t("lessons")}
          </span>
          <span className="tabular-nums">{progress.percent}%</span>
        </div>
      </CardContent>

      <CardFooter>
        <Link
          to="/learning/$courseId"
          params={{ courseId: course.id }}
          className={buttonVariants({ variant: "default", size: "sm" })}
        >
          {completed ? t("Review Course") : t("Continue Course")}
        </Link>
      </CardFooter>
    </Card>
  )
}
