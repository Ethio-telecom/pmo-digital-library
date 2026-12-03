import {
  createFileRoute,
  Outlet,
  redirect,
  useRouterState,
} from "@tanstack/react-router"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { SiteHeader } from "@/components/layout/site-header"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { getSession } from "@/features/auth"
import { setSessionScope } from "@/features/auth/session-cache"
import { AppAbilityProvider, getAbilityRules } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"

export const Route = createFileRoute("/_main")({
  beforeLoad: async ({ context }) => {
    const session = await getSession()

    if (!session) {
      throw redirect({ to: "/login" })
    }

    const rules = await getAbilityRules()
    await setSessionScope(context.queryClient, session.user.id, rules)
    return { session, rules }
  },
  component: MainLayout,
})

function AccessPending() {
  const { t } = useI18n()
  return (
    <section className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-semibold">{t("Access pending")}</h1>
      <p className="mt-2 text-muted-foreground">
        {t("Your account has no role yet. Ask an administrator to assign one.")}
      </p>
    </section>
  )
}

function MainLayout() {
  const { session, rules } = Route.useRouteContext()
  // Match the registered course-player route id — not the URL pattern —
  // so static paths like /learning/catalog keep the app sidebar.
  const isCoursePlayer = useRouterState({
    select: (state) =>
      state.matches.some(
        (match) => match.routeId === "/_main/learning/$courseId"
      ),
  })

  if (isCoursePlayer) {
    return (
      <AppAbilityProvider rules={rules} userId={session.user.id}>
        <div className="flex min-h-svh w-full flex-col bg-background">
          {rules.length === 0 ? <AccessPending /> : <Outlet />}
        </div>
      </AppAbilityProvider>
    )
  }

  return (
    <AppAbilityProvider rules={rules} userId={session.user.id}>
      <SidebarProvider
        style={
          {
            "--sidebar-width": "calc(var(--spacing) * 64)",
            "--header-height": "calc(var(--spacing) * 12)",
          } as React.CSSProperties
        }
      >
        <AppSidebar user={session.user} variant="inset" />
        <SidebarInset>
          <SiteHeader />
          <div className="flex flex-1 flex-col">
            <div className="@container/main flex flex-1 flex-col gap-2">
              {rules.length === 0 ? <AccessPending /> : <Outlet />}
            </div>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </AppAbilityProvider>
  )
}
