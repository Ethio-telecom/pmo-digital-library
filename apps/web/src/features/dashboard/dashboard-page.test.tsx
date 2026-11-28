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
        courseCount: 125,
        publishedCourseCount: 100,
        employeeCount: 48,
        enrollmentCount: 65,
        activeEnrollmentCount: 40,
        completedEnrollmentCount: 25,
        completionPercent: 38,
        certificateCount: 25,
      },
      daily: [{ date: "2026-09-23", enrollments: 2, certificates: 1 }],
      enrollmentStatus: [
        { status: "active", count: 40 },
        { status: "completed", count: 25 },
      ],
      topCourses: [{ title: "Onboarding", enrollments: 12 }],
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

it("displays server totals and chart summaries beyond one course page", () => {
  render(
    <AppAbilityProvider
      rules={[{ action: "manage", subject: "all" }]}
      userId="user-1"
    >
      <DashboardPage />
    </AppAbilityProvider>
  )

  expect(screen.getByText("125")).toBeTruthy()
  expect(screen.getByText("100 of 125 courses published")).toBeTruthy()
  expect(screen.getByText("25 of 65 enrollments completed")).toBeTruthy()
  expect(
    screen.getByText("3 enrollments and certificates last 3 months")
  ).toBeTruthy()
  expect(screen.getByText("65 enrollments by status")).toBeTruthy()
})
