import { Link } from "@tanstack/react-router"
import { BookOpenIcon } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { RowActions } from "@/components/table/row-actions"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useI18n } from "@/features/i18n/i18n-provider"
import { CourseStatusBadge, DeliveryTypeBadge } from "./course-values"
import type { Course } from "./courses-api"
import { CoursesForm } from "./courses-form"

/**
 * The Courses list as Docebo-style cards — an alternate display of the same
 * server-paginated list. Cards show code, title, status/delivery badges, and
 * capacity; the title opens the course detail and the row menu keeps the same
 * `Can I="update" a="Course"` gating as the table.
 */
export function CourseCardGrid({ courses }: { courses: Course[] }) {
  if (courses.length === 0) {
    return (
      <EmptyState
        icon={BookOpenIcon}
        title="No courses match your search"
        description="Try a different search or filter to see more courses."
      />
    )
  }

  return (
    <div className="grid gap-3 px-4 sm:grid-cols-2 xl:grid-cols-3 lg:px-6">
      {courses.map((course) => (
        <CourseCard key={course.id} course={course} />
      ))}
    </div>
  )
}

function CourseCard({ course }: { course: Course }) {
  const { t } = useI18n()
  const capacity =
    course.capacity != null ? String(course.capacity) : t("Unlimited")

  return (
    <Card className="h-full justify-between">
      <CardHeader>
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <BookOpenIcon className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <CardTitle className="truncate">
              <Link
                to="/courses/$courseId"
                params={{ courseId: course.id }}
                className="hover:underline"
              >
                {course.title}
              </Link>
            </CardTitle>
            <span className="truncate text-xs font-medium tracking-wide text-muted-foreground uppercase tabular-nums">
              {course.code}
            </span>
          </div>
        </div>
        <CardAction>
          <RowActions
            subject="Course"
            record={course}
            view={
              <Link to="/courses/$courseId" params={{ courseId: course.id }} />
            }
            edit={(open, onOpenChange) => (
              <CoursesForm
                course={course}
                open={open}
                onOpenChange={onOpenChange}
              />
            )}
          />
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <CourseStatusBadge status={course.status} />
          <DeliveryTypeBadge type={course.deliveryType} />
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{t("Capacity")}</span>
          <span className="tabular-nums">{capacity}</span>
        </div>
      </CardContent>
    </Card>
  )
}
