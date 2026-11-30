import { createFileRoute } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { CanView, requirePageAbility } from "@/features/authz"
import { catalogQueryOptions } from "@/features/enrollments"
import { LearningCatalog } from "@/features/learning"

export const Route = createFileRoute("/_main/learning/catalog")({
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Course")
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      catalogQueryOptions({ page: 1, perPage: 50 })
    ),
  errorComponent: RouteError,
  component: CatalogPage,
})

function CatalogPage() {
  return (
    <CanView a="Course">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="Course Catalog"
          subtitle="Browse open courses you can join or request enrollment into."
        />
        <LearningCatalog />
      </div>
    </CanView>
  )
}
