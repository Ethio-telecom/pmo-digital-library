import { cleanup, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, expect, it, vi } from "vitest"

import { AppAbilityProvider } from "@/features/authz"
import { DashboardPage } from "./dashboard-page"

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useQuery: () => ({
    isPending: false,
    data: {
      stats: {
        projectCount: 125,
        projectsThisMonth: 4,
        taggedProjectCount: 100,
        taskCount: 3,
        openTaskCount: 2,
        todoCount: 1,
        inProgressCount: 1,
        doneCount: 1,
        highPriorityOpenCount: 1,
        overdueCount: 1,
        completionPercent: 33,
      },
      daily: [{ date: "2026-09-23", projects: 2, tasks: 1 }],
      priorities: [{ priority: "high", count: 3 }],
      assignees: [{ assignee: "Ada", onSchedule: 1, overdue: 1 }],
    },
  }),
}))

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }))

afterEach(cleanup)

it("displays server totals and chart summaries beyond one project page", () => {
  render(
    <AppAbilityProvider
      rules={[{ action: "manage", subject: "all" }]}
      userId="user-1"
    >
      <DashboardPage />
    </AppAbilityProvider>
  )

  expect(screen.getByText("125")).toBeTruthy()
  expect(screen.getByText("1 to do · 1 in progress")).toBeTruthy()
  expect(screen.getByText("3 projects and tasks last 3 months")).toBeTruthy()
  expect(screen.getByText("3 tasks by urgency")).toBeTruthy()
})
