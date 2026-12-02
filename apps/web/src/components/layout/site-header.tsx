import { useQuery } from "@tanstack/react-query"
import { Link, useMatchRoute } from "@tanstack/react-router"
import { GlobalSearch } from "@/components/layout/global-search"

import { ThemeToggle } from "@/components/layout/theme-toggle"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { useAppAbility } from "@/features/authz"
import { courseQueryOptions } from "@/features/courses/courses-api"
import { departmentQueryOptions } from "@/features/departments/departments-api"
import { useI18n } from "@/features/i18n/i18n-provider"
import { LanguageSelect } from "@/features/i18n/language-select" // feature:i18n
import { NotificationBell } from "@/features/notifications/notification-bell"

const pageTitles = [
  { to: "/dashboard", title: "Dashboard" },
  { to: "/courses", title: "Courses" },
  { to: "/employees", title: "Employees" },
  { to: "/departments", title: "Departments" },
  { to: "/enrollments", title: "Enrollments" },
  { to: "/learning", title: "My Learning" },
  { to: "/certificates", title: "Certificates" },
  { to: "/profile", title: "My Profile" },
  { to: "/settings/users", title: "Users" },
  { to: "/settings/roles", title: "Roles" },
  { to: "/settings/certificate-template", title: "Certificate template" },
  { to: "/settings/organization", title: "Organization settings" },
  { to: "/audit-logs", title: "Audit Logs" },
  { to: "/notifications", title: "Notifications" },
] as const

export function SiteHeader() {
  const { t } = useI18n()
  const matchRoute = useMatchRoute()
  const ability = useAppAbility()
  const courseMatch = matchRoute({ to: "/courses/$courseId" })
  const courseId = courseMatch ? courseMatch.courseId : ""
  const departmentMatch = matchRoute({ to: "/departments/$departmentId" })
  const departmentId = departmentMatch ? departmentMatch.departmentId : ""
  const { data: course } = useQuery({
    ...courseQueryOptions(courseId),
    enabled: Boolean(courseId) && ability.can("read", "Course"),
  })
  const { data: department } = useQuery({
    ...departmentQueryOptions(departmentId),
    enabled: Boolean(departmentId) && ability.can("read", "Department"),
  })
  const title =
    pageTitles.find((page) => matchRoute({ to: page.to, fuzzy: true }))
      ?.title ?? "PMO Office"
  const detail =
    courseId != null && courseId !== ""
      ? {
          listTo: "/courses" as const,
          listLabel: t("Courses"),
          title: course?.title ?? t("Course"),
        }
      : departmentId != null && departmentId !== ""
        ? {
            listTo: "/departments" as const,
            listLabel: t("Departments"),
            title: department?.name ?? t("Department"),
          }
        : null

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          className="mx-2 h-4 data-vertical:self-auto"
        />
        {detail ? (
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap text-base font-medium">
              <BreadcrumbItem className="shrink-0">
                <BreadcrumbLink render={<Link to={detail.listTo} />}>
                  {detail.listLabel}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="block truncate" title={detail.title}>
                  {detail.title}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        ) : (
          <p className="text-base font-medium">{t(title)}</p>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <LanguageSelect /> {/* feature:i18n */}
          <GlobalSearch />
          <NotificationBell />
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
