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
import { courseQueryOptions } from "@/features/courses/courses-api"
import { CourseDetails } from "@/features/courses/courses-details"

export const Route = createFileRoute("/_main/courses/$courseId")({
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Course")
  },
  loader: async ({ context, params }) => {
    try {
      await context.queryClient.ensureQueryData(
        courseQueryOptions(params.courseId)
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
  errorComponent: CourseDetailsError,
  notFoundComponent: CourseDetailsNotFound,
  component: CourseDetailsPage,
})

function CourseDetailsNotFound() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <DetailEmpty
        icon={BookOpenIcon}
        title="Course not found"
        description="This course may have been removed, or the link is incorrect."
        action={
          <Link
            to="/courses"
            className={buttonVariants({ variant: "outline" })}
          >
            Back To Courses
          </Link>
        }
      />
    </div>
  )
}

function CourseDetailsError({ error }: { error: Error }) {
  const router = useRouter()
  const queryErrorResetBoundary = useQueryErrorResetBoundary()

  useEffect(() => {
    queryErrorResetBoundary.reset()
  }, [queryErrorResetBoundary])

  return (
    <DetailError
      message={error.message || "Unable to load course"}
      onRetry={() => void router.invalidate()}
    />
  )
}

function CourseDetailsPage() {
  const { courseId } = Route.useParams()

  return (
    <CanView a="Course">
      <CourseDetails courseId={courseId} />
    </CanView>
  )
}
