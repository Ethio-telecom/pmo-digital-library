import { Link } from "@tanstack/react-router"
import {
  AwardIcon,
  BellIcon,
  BookOpenIcon,
  Building2Icon,
  LibraryIcon,
  ClipboardListIcon,
  GraduationCapIcon,
  IdCardIcon,
  LayoutDashboardIcon,
  ShieldKeyholeIcon,
  UserRoundIcon,
  UsersIcon,
} from "lucide-react"
import type * as React from "react"
import symbolLogo from "@/assets/pmo-symbol.png"
import { BrandLogo } from "@/components/brand-logo"
import { NavMain } from "@/components/layout/nav-main"
import { NavSecondary } from "@/components/layout/nav-secondary"
import { NavUser } from "@/components/layout/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { useI18n } from "@/features/i18n/i18n-provider"

const data = {
  navMain: [
    {
      title: "Dashboard",
      url: "/dashboard",
      icon: <LayoutDashboardIcon />,
    },
    {
      title: "Courses",
      url: "/courses",
      icon: <BookOpenIcon />,
      action: "read",
      subject: "Course",
    },
    {
      title: "Employees",
      url: "/employees",
      icon: <IdCardIcon />,
      action: "read",
      subject: "Employee",
    },
    {
      title: "Departments",
      url: "/departments",
      icon: <Building2Icon />,
      action: "read",
      subject: "Department",
    },
    {
      title: "Enrollments",
      url: "/enrollments",
      icon: <GraduationCapIcon />,
      action: "read",
      subject: "Enrollment",
    },
    {
      title: "My Learning",
      url: "/learning",
      icon: <GraduationCapIcon />,
      action: "read",
      subject: "Enrollment",
    },
    {
      title: "Catalog",
      url: "/learning/catalog",
      icon: <BookOpenIcon />,
      action: "read",
      subject: "Course",
    },
    {
      title: "Digital Library",
      url: "/library",
      icon: <LibraryIcon />,
      action: "read",
      subject: "LibraryDocument",
    },
    {
      title: "Certificates",
      url: "/certificates",
      icon: <AwardIcon />,
      action: "read",
      subject: "Certificate",
    },
    {
      title: "My Profile",
      url: "/profile",
      icon: <UserRoundIcon />,
      action: "read",
      subject: "Employee",
    },
  ] satisfies React.ComponentProps<typeof NavMain>["items"],
  navSecondary: [
    {
      title: "Users",
      url: "/settings/users",
      icon: <UsersIcon />,
      action: "read",
      subject: "User",
    },
    {
      title: "Roles",
      url: "/settings/roles",
      icon: <ShieldKeyholeIcon />,
      action: "read",
      subject: "Role",
    },
    {
      title: "Certificate template",
      url: "/settings/certificate-template",
      icon: <AwardIcon />,
      action: "read",
      subject: "CertificateTemplate",
    },
    {
      title: "Organization",
      url: "/settings/organization",
      icon: <BellIcon />,
      action: "read",
      subject: "OrganizationSettings",
    },
    {
      title: "Audit Logs",
      url: "/audit-logs",
      icon: <ClipboardListIcon />,
      action: "read",
      subject: "AuditLog",
    },
  ] satisfies React.ComponentProps<typeof NavSecondary>["items"],
}

export function AppSidebar({
  user,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  user: {
    name: string
    email: string
    image?: string | null
  }
}) {
  const { t } = useI18n()
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="p-0! text-sidebar-foreground"
              render={<Link to="/dashboard" />}
            >
              <span className="flex items-center gap-2.5 group-data-[collapsible=icon]:hidden">
                <BrandLogo className="size-9 shrink-0" />
                <span className="truncate text-sm font-semibold tracking-tight">
                  PMO Office
                </span>
              </span>
              <img
                src={symbolLogo}
                alt="Office of the Prime Minister"
                className="hidden size-8 rounded-full object-cover group-data-[collapsible=icon]:block"
              />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain
          items={data.navMain.map((item) => ({
            ...item,
            title: t(item.title),
          }))}
        />
        <NavSecondary
          items={data.navSecondary.map((item) => ({
            ...item,
            title: t(item.title),
          }))}
          label={t("Settings")}
          className="mt-auto"
        />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  )
}
