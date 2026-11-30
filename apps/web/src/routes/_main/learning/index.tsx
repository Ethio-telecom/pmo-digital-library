import { createFileRoute, Link } from "@tanstack/react-router"
import { z } from "zod"

import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { buttonVariants } from "@/components/ui/button"
import { CanView, requirePageAbility } from "@/features/authz"
import { myCoursesQueryOptions } from "@/features/enrollments"
import { useI18n } from "@/features/i18n/i18n-provider"
import { LearningHome } from "@/features/learning"

const learningSearchSchema = z.object({
  status: z
    .enum(["all", "in-progress", "pending", "completed"])
    .optional()
    .catch("all"),
})

export const Route = createFileRoute("/_main/learning/")({
  validateSearch: learningSearchSchema,
  beforeLoad: ({ context }) => {
    requirePageAbility(context.rules, "read", "Enrollment")
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(myCoursesQueryOptions),
  errorComponent: RouteError,
  component: LearningPage,
})

function LearningPage() {
  const { t } = useI18n()
  const { status } = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
    <CanView a="Enrollment">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="My Learning"
          subtitle="The courses you are enrolled in, with your progress."
          actions={
            <Link
              to="/learning/catalog"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {t("Browse catalog")}
            </Link>
          }
        />
        <LearningHome
          filter={status ?? "all"}
          onFilterChange={(next) =>
            void navigate({
              search: (prev) => ({
                ...prev,
                status: next === "all" ? undefined : next,
              }),
            })
          }
        />
      </div>
    </CanView>
  )
}
