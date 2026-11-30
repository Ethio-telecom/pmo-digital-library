import { useQueryErrorResetBoundary } from "@tanstack/react-query"
import {
  createFileRoute,
  Link,
  notFound,
  useRouter,
} from "@tanstack/react-router"
import { Building2Icon } from "lucide-react"
import { useEffect } from "react"
import {
  DetailEmpty,
  DetailError,
  DetailPagePending,
} from "@/components/detail-page"
import { buttonVariants } from "@/components/ui/button"
import { CanView, requirePageAbility } from "@/features/authz"
import {
  DepartmentDetails,
  departmentQueryOptions,
} from "@/features/departments"
import { sectionTableSearch } from "@/features/sections"

export const Route = createFileRoute("/_main/departments/$departmentId")({
  validateSearch: sectionTableSearch.validateSearch,
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Department")
  },
  loader: async ({ context, params }) => {
    try {
      await context.queryClient.ensureQueryData(
        departmentQueryOptions(params.departmentId)
      )
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message === "Department not found" ||
          (error as { status?: number }).status === 404)
      ) {
        throw notFound()
      }

      throw error
    }
  },
  pendingComponent: DetailPagePending,
  errorComponent: DepartmentDetailsError,
  notFoundComponent: DepartmentDetailsNotFound,
  component: DepartmentDetailsPage,
})

function DepartmentDetailsNotFound() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <DetailEmpty
        icon={Building2Icon}
        title="Department not found"
        description="This department may have been removed, or the link is incorrect."
        action={
          <Link
            to="/departments"
            className={buttonVariants({ variant: "outline" })}
          >
            Back To Departments
          </Link>
        }
      />
    </div>
  )
}

function DepartmentDetailsError({ error }: { error: Error }) {
  const router = useRouter()
  const queryErrorResetBoundary = useQueryErrorResetBoundary()

  useEffect(() => {
    queryErrorResetBoundary.reset()
  }, [queryErrorResetBoundary])

  return (
    <DetailError
      message={error.message || "Unable to load department"}
      onRetry={() => void router.invalidate()}
    />
  )
}

function DepartmentDetailsPage() {
  const { departmentId } = Route.useParams()

  return (
    <CanView a="Department">
      <DepartmentDetails departmentId={departmentId} />
    </CanView>
  )
}
