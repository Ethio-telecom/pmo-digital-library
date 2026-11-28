import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useAppAbility } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import { dashboardQueryOptions } from "./dashboard-api"

function formatCount(value: number | undefined) {
  if (value == null) {
    return "—"
  }

  return value.toLocaleString("en-US")
}

function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return count === 1 ? singular : plural
}

export function SectionCards() {
  const { t, language } = useI18n()
  const number = (value: number) =>
    value.toLocaleString(language === "am" ? "am-ET" : "en-US")
  const ability = useAppAbility()
  const canReadCourses = ability.can("read", "Course")
  const canReadEmployees = ability.can("read", "Employee")
  const canReadEnrollments = ability.can("read", "Enrollment")
  const canReadCertificates = ability.can("read", "Certificate")

  const summary = useQuery(dashboardQueryOptions)
  const stats = summary.data?.stats ?? {
    courseCount: 0,
    publishedCourseCount: 0,
    employeeCount: 0,
    enrollmentCount: 0,
    activeEnrollmentCount: 0,
    completedEnrollmentCount: 0,
    completionPercent: 0,
    certificateCount: 0,
  }
  const pending = summary.isPending

  return (
    <div className="grid grid-cols-1 gap-4 px-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs lg:px-6 @xl/main:grid-cols-2 @5xl/main:grid-cols-4 dark:*:data-[slot=card]:bg-card">
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("Courses")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {pending ? "—" : formatCount(stats.courseCount)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              {stats.publishedCourseCount > 0 ? (
                <TrendingUpIcon />
              ) : (
                <TrendingDownIcon />
              )}
              {pending
                ? "—"
                : `${number(stats.publishedCourseCount)} ${t("published")}`}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {stats.courseCount === 0
              ? t("No courses yet")
              : language === "am"
                ? `${number(stats.publishedCourseCount)} ${t("of")} ${number(stats.courseCount)} ${t("published")}`
                : `${stats.publishedCourseCount} of ${stats.courseCount} ${pluralize(stats.courseCount, "course")} published`}
          </div>
          <div className="text-muted-foreground">
            {canReadCourses ? (
              <Link to="/courses" className="hover:text-foreground">
                {t("View all courses")}
              </Link>
            ) : (
              t("Learning catalog")
            )}
          </div>
        </CardFooter>
      </Card>
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("Employees")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {pending ? "—" : formatCount(stats.employeeCount)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              {stats.employeeCount > 0 ? (
                <TrendingUpIcon />
              ) : (
                <TrendingDownIcon />
              )}
              {pending
                ? "—"
                : `${number(stats.employeeCount)} ${t("onboarded")}`}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {stats.employeeCount === 0
              ? t("No employees yet")
              : language === "am"
                ? `${number(stats.employeeCount)} ${t("employees")}`
                : `${stats.employeeCount} ${pluralize(stats.employeeCount, "employee")} in the directory`}
          </div>
          <div className="text-muted-foreground">
            {canReadEmployees ? (
              <Link to="/employees" className="hover:text-foreground">
                {t("View all employees")}
              </Link>
            ) : (
              t("Team directory")
            )}
          </div>
        </CardFooter>
      </Card>
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("Enrollments")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {pending ? "—" : formatCount(stats.activeEnrollmentCount)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              {stats.activeEnrollmentCount > 0 ? (
                <TrendingUpIcon />
              ) : (
                <TrendingDownIcon />
              )}
              {pending
                ? "—"
                : `${number(stats.activeEnrollmentCount)} ${t("active")}`}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {stats.enrollmentCount === 0
              ? t("No enrollments yet")
              : language === "am"
                ? `${number(stats.completedEnrollmentCount)} ${t("of")} ${number(stats.enrollmentCount)} ${t("completed")}`
                : `${stats.completedEnrollmentCount} of ${stats.enrollmentCount} ${pluralize(stats.enrollmentCount, "enrollment")} completed`}
          </div>
          <div className="text-muted-foreground">
            {canReadEnrollments ? (
              <Link to="/enrollments" className="hover:text-foreground">
                {t("View all enrollments")}
              </Link>
            ) : (
              t("Active learning paths")
            )}
          </div>
        </CardFooter>
      </Card>
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("Certificates")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {pending ? "—" : formatCount(stats.certificateCount)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              {stats.completionPercent > 0 ? (
                <TrendingUpIcon />
              ) : (
                <TrendingDownIcon />
              )}
              {pending ? "—" : `${stats.completionPercent}% ${t("completion")}`}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {stats.certificateCount === 0
              ? t("No certificates issued yet")
              : language === "am"
                ? `${number(stats.certificateCount)} ${t("issued")}`
                : `${stats.certificateCount} ${pluralize(stats.certificateCount, "certificate")} issued`}
          </div>
          <div className="text-muted-foreground">
            {canReadCertificates ? (
              <Link to="/certificates" className="hover:text-foreground">
                {t("View all certificates")}
              </Link>
            ) : (
              t("Verified achievements")
            )}
          </div>
        </CardFooter>
      </Card>
    </div>
  )
}
