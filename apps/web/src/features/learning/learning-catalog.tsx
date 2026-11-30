import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { BookOpenIcon, LibraryIcon } from "lucide-react"
import { toast } from "sonner"
import { EmptyState } from "@/components/empty-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  type CatalogCourse,
  catalogQueryOptions,
  ENROLLMENT_MODE_LABELS,
  selfEnroll,
} from "@/features/enrollments"
import { useI18n } from "@/features/i18n/i18n-provider"

/** Browse published open/approval courses and self-enroll or request. */
export function LearningCatalog() {
  const { data } = useSuspenseQuery(
    catalogQueryOptions({ page: 1, perPage: 50 })
  )

  if (data.items.length === 0) {
    return (
      <EmptyState
        icon={LibraryIcon}
        title="No Courses Available"
        description="There are no open or approval-required courses to join yet."
      />
    )
  }

  return (
    <div className="grid gap-3 px-4 sm:grid-cols-2 xl:grid-cols-3 lg:px-6">
      {data.items.map((course) => (
        <CatalogCard key={course.id} course={course} />
      ))}
    </div>
  )
}

function CatalogCard({ course }: { course: CatalogCourse }) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const enroll = useMutation({
    mutationFn: () => selfEnroll({ courseId: course.id }),
    onSuccess: async (row) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["learning"] }),
        queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
      ])
      toast.success(
        row.status === "pending_approval"
          ? t("Enrollment requested")
          : t("Enrolled successfully"),
        { description: course.title }
      )
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to enroll")
      ),
  })

  const status = course.enrollment?.status
  let actionLabel = t("Enroll")
  let actionDisabled = !course.canEnroll && !course.canRequest
  if (course.canRequest) actionLabel = t("Request enrollment")
  if (status === "active") {
    actionLabel = t("Already enrolled")
    actionDisabled = true
  } else if (status === "pending_approval") {
    actionLabel = t("Pending approval")
    actionDisabled = true
  } else if (status === "completed") {
    actionLabel = t("Completed")
    actionDisabled = true
  } else if (!course.prerequisitesMet) {
    actionLabel = t("Prerequisites unmet")
    actionDisabled = true
  } else if (course.atCapacity) {
    actionLabel = t("Full")
    actionDisabled = true
  }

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
          <Badge variant="outline">
            {t(ENROLLMENT_MODE_LABELS[course.enrollmentMode])}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
        {course.description ? (
          <p className="line-clamp-3">{course.description}</p>
        ) : null}
        {course.prerequisites.length > 0 ? (
          <p>
            {t("Prerequisites")}:{" "}
            {course.prerequisites.map((p) => p.code).join(", ")}
          </p>
        ) : null}
        {course.unmetPrerequisites.length > 0 ? (
          <p className="text-amber-700 dark:text-amber-400">
            {t("Complete first")}:{" "}
            {course.unmetPrerequisites.map((p) => p.code).join(", ")}
          </p>
        ) : null}
      </CardContent>
      <CardFooter>
        <Button
          size="sm"
          disabled={actionDisabled || enroll.isPending}
          onClick={() => enroll.mutate()}
        >
          {enroll.isPending ? t("Submitting...") : actionLabel}
        </Button>
      </CardFooter>
    </Card>
  )
}
