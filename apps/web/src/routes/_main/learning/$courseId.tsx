import { useQueryErrorResetBoundary } from "@tanstack/react-query"
import {
  createFileRoute,
  Link,
  notFound,
  useRouter,
} from "@tanstack/react-router"
import { BookOpenIcon } from "lucide-react"
import { useEffect } from "react"
import {
  DetailEmpty,
  DetailError,
  DetailPagePending,
} from "@/components/detail-page"
import { buttonVariants } from "@/components/ui/button"
import { CanView, requirePageAbility } from "@/features/authz"
import { learnerCourseQueryOptions } from "@/features/enrollments"
import { LearningCourse } from "@/features/learning"

export const Route = createFileRoute("/_main/learning/$courseId")({
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Enrollment")
  },
  loader: async ({ context, params }) => {
    try {
      await context.queryClient.ensureQueryData(
        learnerCourseQueryOptions(params.courseId)
      )
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message === "Course not found" ||
          (error as { status?: number }).status === 404)
      ) {
        throw notFound()
      }
      throw error
    }
  },
  pendingComponent: DetailPagePending,
  errorComponent: CoursePlayerError,
  notFoundComponent: CoursePlayerNotFound,
  component: CoursePlayerPage,
})

function CoursePlayerNotFound() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <DetailEmpty
        icon={BookOpenIcon}
        title="Course not found"
        description="This course may have been removed, or the link is incorrect."
        action={
          <Link
            to="/learning"
            className={buttonVariants({ variant: "outline" })}
          >
            Back To My Learning
          </Link>
        }
      />
    </div>
  )
}

function CoursePlayerError({ error }: { error: Error }) {
  const router = useRouter()
  const queryErrorResetBoundary = useQueryErrorResetBoundary()

  useEffect(() => {
    queryErrorResetBoundary.reset()
  }, [queryErrorResetBoundary])

  const forbidden = /not enrolled/i.test(error.message)
  return (
    <DetailError
      message={
        forbidden
          ? "You are not enrolled in this course."
          : error.message || "Unable to load course"
      }
      onRetry={() => void router.invalidate()}
    />
  )
}

function CoursePlayerPage() {
  const { courseId } = Route.useParams()
  return (
    <CanView a="Enrollment">
      <LearningCourse courseId={courseId} />
    </CanView>
  )
}
