import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import {
  AwardIcon,
  BellIcon,
  BookOpenIcon,
  Building2Icon,
  ClipboardListIcon,
  GraduationCapIcon,
  IdCardIcon,
  LayoutDashboardIcon,
  SearchIcon,
  ShieldKeyholeIcon,
  UsersIcon,
} from "lucide-react"
import * as React from "react"
import { Button } from "@/components/ui/button"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { useAppAbility } from "@/features/authz"
import {
  type Certificate,
  listCertificates,
} from "@/features/certificates/certificates-api"
import { listCourses } from "@/features/courses/courses-api"
import {
  type Employee,
  employeesQueryOptions,
} from "@/features/employees/employees-api"
import {
  type Enrollment,
  listEnrollments,
} from "@/features/enrollments/enrollments-api"
import { useI18n } from "@/features/i18n/i18n-provider"
import { workspaceRolesQueryOptions } from "@/features/roles/roles-api"
import { usersQueryOptions } from "@/features/users/users-api"

const pages = [
  { title: "Dashboard", to: "/dashboard", icon: LayoutDashboardIcon },
  {
    title: "My Learning",
    to: "/learning",
    icon: GraduationCapIcon,
    subject: "Enrollment",
  },
  { title: "Courses", to: "/courses", icon: BookOpenIcon, subject: "Course" },
  {
    title: "Employees",
    to: "/employees",
    icon: IdCardIcon,
    subject: "Employee",
  },
  {
    title: "Departments",
    to: "/departments",
    icon: Building2Icon,
    subject: "Department",
  },
  {
    title: "Enrollments",
    to: "/enrollments",
    icon: GraduationCapIcon,
    subject: "Enrollment",
  },
  {
    title: "Certificates",
    to: "/certificates",
    icon: AwardIcon,
    subject: "Certificate",
  },
  { title: "Users", to: "/settings/users", icon: UsersIcon, subject: "User" },
  {
    title: "Roles",
    to: "/settings/roles",
    icon: ShieldKeyholeIcon,
    subject: "Role",
  },
  {
    title: "Audit Logs",
    to: "/audit-logs",
    icon: ClipboardListIcon,
    subject: "AuditLog",
  },
  { title: "Notifications", to: "/notifications", icon: BellIcon },
] as const

type ReadSubject =
  | "Course"
  | "Employee"
  | "Department"
  | "Enrollment"
  | "Certificate"
  | "User"
  | "Role"

export function GlobalSearch() {
  const { t } = useI18n()
  const ability = useAppAbility()
  const navigate = useNavigate()
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const term = query.trim().toLocaleLowerCase()
  const hasTerm = term.length >= 2
  const [courseTerm, setCourseTerm] = React.useState("")
  const canRead = (subject: ReadSubject) => ability.can("read", subject)

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setOpen((current) => !current)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  React.useEffect(() => {
    const timer = window.setTimeout(() => setCourseTerm(term), 250)
    return () => window.clearTimeout(timer)
  }, [term])

  const courses = useQuery({
    queryKey: ["global-search", "courses", courseTerm],
    queryFn: () => listCourses({ page: 1, perPage: 20, search: courseTerm }),
    enabled: open && courseTerm.length >= 2 && canRead("Course"),
    staleTime: 30_000,
  })
  const employees = useQuery({
    ...employeesQueryOptions,
    enabled: open && hasTerm && canRead("Employee"),
  })
  const enrollments = useQuery({
    queryKey: ["global-search", "enrollments", term],
    queryFn: () => listEnrollments({ page: 1, perPage: 20, search: term }),
    enabled: open && hasTerm && canRead("Enrollment"),
    staleTime: 30_000,
  })
  const certificates = useQuery({
    queryKey: ["global-search", "certificates", term],
    queryFn: () => listCertificates({ page: 1, perPage: 20, search: term }),
    enabled: open && hasTerm && canRead("Certificate"),
    staleTime: 30_000,
  })
  const users = useQuery({
    ...usersQueryOptions,
    enabled: open && hasTerm && canRead("User"),
  })
  const roles = useQuery({
    ...workspaceRolesQueryOptions,
    enabled: open && hasTerm && canRead("Role"),
  })

  const visiblePages = pages.filter(
    (page) =>
      (!("subject" in page) || ability.can("read", page.subject)) &&
      (!term ||
        t(page.title).toLocaleLowerCase().includes(term) ||
        page.title.toLocaleLowerCase().includes(term))
  )
  const matchingCourses =
    hasTerm && canRead("Course") && courseTerm === term
      ? (courses.data?.items ?? [])
      : []
  const matchingEmployees =
    hasTerm && canRead("Employee")
      ? ((employees.data ?? []) as Employee[])
          .filter((employee) =>
            `${employee.employeeNumber} ${employee.name} ${employee.email}`
              .toLocaleLowerCase()
              .includes(term)
          )
          .slice(0, 10)
      : []
  const matchingEnrollments =
    hasTerm && canRead("Enrollment")
      ? ((enrollments.data?.items ?? []) as Enrollment[]).slice(0, 10)
      : []
  const matchingCertificates =
    hasTerm && canRead("Certificate")
      ? ((certificates.data?.items ?? []) as Certificate[]).slice(0, 10)
      : []
  const matchingUsers =
    hasTerm && canRead("User")
      ? (users.data ?? [])
          .filter((user) =>
            `${user.name} ${user.email}`.toLocaleLowerCase().includes(term)
          )
          .slice(0, 10)
      : []
  const matchingRoles =
    hasTerm && canRead("Role")
      ? (roles.data ?? [])
          .filter((role) => role.name.toLocaleLowerCase().includes(term))
          .slice(0, 10)
      : []
  const hasRecords =
    matchingCourses.length +
      matchingEmployees.length +
      matchingEnrollments.length +
      matchingCertificates.length +
      matchingUsers.length +
      matchingRoles.length >
    0
  const pending =
    hasTerm &&
    ((canRead("Course") && courseTerm !== term) ||
      [courses, employees, enrollments, certificates, users, roles].some(
        (result) => result.isFetching
      ))

  function select(action: () => void) {
    setOpen(false)
    setQuery("")
    action()
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("Search")}
        onClick={() => setOpen(true)}
      >
        <SearchIcon aria-hidden="true" />
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setQuery("")
        }}
        title={t("Search")}
        description={t("Search pages and records")}
      >
        <CommandInput
          aria-label={t("Search pages and records")}
          placeholder={t("Search pages and records…")}
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          <CommandEmpty>
            {pending ? t("Searching…") : t("No results found.")}
          </CommandEmpty>
          {visiblePages.length > 0 && (
            <CommandGroup heading={t("Pages")}>
              {visiblePages.map((page) => (
                <CommandItem
                  key={page.to}
                  value={`page ${page.title}`}
                  onSelect={() => select(() => navigate({ to: page.to }))}
                >
                  <page.icon aria-hidden="true" />
                  {t(page.title)}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {hasTerm && (
            <>
              {visiblePages.length > 0 && hasRecords && <CommandSeparator />}
              {matchingCourses.length > 0 && (
                <CommandGroup heading={t("Courses")}>
                  {matchingCourses.map((course) => (
                    <CommandItem
                      key={course.id}
                      value={`course ${course.code} ${course.title} ${course.id}`}
                      onSelect={() =>
                        select(() =>
                          navigate({
                            to: "/courses/$courseId",
                            params: { courseId: course.id },
                          })
                        )
                      }
                    >
                      <BookOpenIcon aria-hidden="true" />
                      <span className="truncate">{course.title}</span>
                      <span className="ml-auto truncate text-xs text-muted-foreground">
                        {course.code}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {matchingEmployees.length > 0 && (
                <CommandGroup heading={t("Employees")}>
                  {matchingEmployees.map((employee) => (
                    <CommandItem
                      key={employee.id}
                      value={`employee ${employee.employeeNumber} ${employee.name} ${employee.id}`}
                      onSelect={() =>
                        select(() =>
                          navigate({
                            to: "/employees",
                            search: { q: employee.name },
                          })
                        )
                      }
                    >
                      <IdCardIcon aria-hidden="true" />
                      <span className="truncate">{employee.name}</span>
                      <span className="ml-auto truncate text-xs text-muted-foreground">
                        {employee.employeeNumber}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {matchingEnrollments.length > 0 && (
                <CommandGroup heading={t("Enrollments")}>
                  {matchingEnrollments.map((enrollment) => (
                    <CommandItem
                      key={enrollment.id}
                      value={`enrollment ${enrollment.employeeName} ${enrollment.courseTitle} ${enrollment.id}`}
                      onSelect={() =>
                        select(() =>
                          navigate({
                            to: "/enrollments",
                            search: { q: enrollment.employeeName },
                          })
                        )
                      }
                    >
                      <GraduationCapIcon aria-hidden="true" />
                      <span className="truncate">
                        {enrollment.employeeName || enrollment.employeeNumber}
                      </span>
                      <span className="ml-auto truncate text-xs text-muted-foreground">
                        {enrollment.courseTitle}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {matchingCertificates.length > 0 && (
                <CommandGroup heading={t("Certificates")}>
                  {matchingCertificates.map((certificate) => (
                    <CommandItem
                      key={certificate.id}
                      value={`certificate ${certificate.certificateNumber} ${certificate.employeeName} ${certificate.id}`}
                      onSelect={() =>
                        select(() =>
                          navigate({
                            to: "/certificates",
                            search: { q: certificate.certificateNumber },
                          })
                        )
                      }
                    >
                      <AwardIcon aria-hidden="true" />
                      <span className="truncate">
                        {certificate.certificateNumber}
                      </span>
                      <span className="ml-auto truncate text-xs text-muted-foreground">
                        {certificate.employeeName}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {matchingUsers.length > 0 && (
                <CommandGroup heading={t("Users")}>
                  {matchingUsers.map((user) => (
                    <CommandItem
                      key={user.id}
                      value={`user ${user.name} ${user.email}`}
                      onSelect={() =>
                        select(() =>
                          navigate({
                            to: "/settings/users",
                            search: { q: user.name },
                          })
                        )
                      }
                    >
                      <UsersIcon aria-hidden="true" />
                      <span className="truncate">{user.name}</span>
                      <span className="ml-auto truncate text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {matchingRoles.length > 0 && (
                <CommandGroup heading={t("Roles")}>
                  {matchingRoles.map((role) => (
                    <CommandItem
                      key={role.id}
                      value={`role ${role.name} ${role.key}`}
                      onSelect={() =>
                        select(() =>
                          navigate({
                            to: "/settings/roles",
                            search: { q: role.name },
                          })
                        )
                      }
                    >
                      <ShieldKeyholeIcon aria-hidden="true" />
                      <span className="truncate">{role.name}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </>
          )}
        </CommandList>
        <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
          <span>{t("Use ↑↓ to navigate and Enter to open")}</span>
          <span>Esc</span>
        </div>
      </CommandDialog>
    </>
  )
}
