import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { Course } from "./courses-api"
import { CourseCardGrid } from "./courses-card-grid"

const queryClient = new QueryClient()

function renderGrid(courses: Course[]) {
  return render(
    <QueryClientProvider client={queryClient}>
      <CourseCardGrid courses={courses} />
    </QueryClientProvider>
  )
}

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...props
  }: {
    to: string
    params?: { courseId?: string }
    children: ReactNode
  }) => (
    <a href={params?.courseId ? `/courses/${params.courseId}` : to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}))

vi.mock("@/features/authz", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Can: ({ children }: { children: ReactNode }) => children,
  useAppAbility: () => ({ can: () => true }),
}))

function makeCourse(overrides: Partial<Course> & { id: string }): Course {
  return {
    code: "SAFE-101",
    title: "Workplace Safety",
    description: null,
    deliveryType: "online",
    status: "published",
    enrollmentMode: "invite_only",
    capacity: null,
    createdBy: null,
    archivedAt: null,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  }
}

const published = makeCourse({
  id: "c-published",
  title: "Workplace Safety",
  code: "SAFE-101",
  status: "published",
  capacity: 25,
})
const draft = makeCourse({
  id: "c-draft",
  title: "Data Privacy",
  code: "PRIV-201",
  status: "draft",
  capacity: null,
})

afterEach(cleanup)

let courses: Course[] = []
beforeEach(() => {
  courses = [published, draft]
})

describe("CourseCardGrid", () => {
  it("renders one card per course with code, title, status, delivery and capacity", () => {
    renderGrid(courses)

    expect(screen.getByText("Workplace Safety")).toBeTruthy()
    expect(screen.getByText("Data Privacy")).toBeTruthy()
    expect(screen.getByText("SAFE-101")).toBeTruthy()
    expect(screen.getByText("PRIV-201")).toBeTruthy()

    const publishedCard = screen
      .getByText("Workplace Safety")
      .closest('[data-slot="card"]') as HTMLElement
    expect(within(publishedCard).getByText("Published")).toBeTruthy()
    expect(within(publishedCard).getByText("Online")).toBeTruthy()
    expect(within(publishedCard).getByText("25")).toBeTruthy()

    const draftCard = screen
      .getByText("Data Privacy")
      .closest('[data-slot="card"]') as HTMLElement
    expect(within(draftCard).getByText("Draft")).toBeTruthy()
    expect(within(draftCard).getByText("Unlimited")).toBeTruthy()
  })

  it("links each card title to its course detail", () => {
    renderGrid(courses)

    expect(
      screen
        .getByRole("link", { name: "Workplace Safety" })
        .getAttribute("href")
    ).toBe("/courses/c-published")
    expect(
      screen.getByRole("link", { name: "Data Privacy" }).getAttribute("href")
    ).toBe("/courses/c-draft")
  })

  it("shows an empty state when there are no courses", () => {
    renderGrid([])

    expect(screen.getByText("No courses match your search")).toBeTruthy()
  })
})
