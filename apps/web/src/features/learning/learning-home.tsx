import { useSuspenseQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { BookOpenIcon, GraduationCapIcon } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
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

export function LearningHome() {
  const { data: enrollments } = useSuspenseQuery(myCoursesQueryOptions)

  if (enrollments.length === 0) {
    return (
      <EmptyState
        icon={GraduationCapIcon}
        title="No Courses Yet"
        description="You are not enrolled in any courses yet. Your assigned courses will appear here."
      />
    )
  }

  return (
    <div className="flex flex-col gap-3 px-4 lg:px-6">
      {enrollments.map((enrollment) => (
        <LearnerCourseCard key={enrollment.id} enrollment={enrollment} />
      ))}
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
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <BookOpenIcon className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="truncate font-medium">{course.title}</span>
            <span className="truncate text-xs text-muted-foreground tabular-nums">
              {course.code}
            </span>
          </div>
        </div>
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
      </div>

      <div className="flex flex-col gap-1.5">
        <ProgressBar percent={progress.percent} />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {progress.completedLessons}/{progress.totalLessons} {t("lessons")}
          </span>
          <span className="tabular-nums">{progress.percent}%</span>
        </div>
      </div>

      <div>
        <Link
          to="/learning/$courseId"
          params={{ courseId: course.id }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {completed ? t("Review Course") : t("Continue Course")}
        </Link>
      </div>
    </div>
  )
}
