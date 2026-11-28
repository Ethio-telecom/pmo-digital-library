import { createFileRoute } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { CanView, requirePageAbility } from "@/features/authz"
import { CoursesTable, coursePageQueryOptions } from "@/features/courses"
import { courseTableSearch } from "@/features/courses/courses-table-columns"

export const Route = createFileRoute("/_main/courses/")({
  validateSearch: (search: Record<string, unknown>) => ({
    ...courseTableSearch.validateSearch(search),
    // Optional so plain `to="/courses"` links stay valid; defaults to the table.
    ...(search.view === "cards" ? { view: "cards" as const } : {}),
  }),
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Course")
  },
  loaderDeps: ({ search }) => courseTableSearch.toQuery(search),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(coursePageQueryOptions(deps)),
  errorComponent: RouteError,
  component: CoursesPage,
})

function CoursesPage() {
  return (
    <CanView a="Course">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="Courses"
          subtitle="Author online courses, arrange modules and lessons, and publish them for learners."
        />
        <CoursesTable />
      </div>
    </CanView>
  )
}
