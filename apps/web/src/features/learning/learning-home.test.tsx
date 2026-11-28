import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { LearnerCourseSummary } from "@/features/enrollments"
import { LearningHome } from "./learning-home"

let mockCourses: LearnerCourseSummary[] = []

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSuspenseQuery: () => ({ data: mockCourses }),
}))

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
    <a href={params?.courseId ? `/learning/${params.courseId}` : to} {...props}>
      {children}
    </a>
  ),
}))

function makeCourse(
  overrides: Partial<LearnerCourseSummary> & {
    id: string
    title: string
    code: string
    completed: boolean
    percent: number
  }
): LearnerCourseSummary {
  const { completed, percent, ...rest } = overrides
  return {
    status: completed ? "completed" : "active",
    enrolledAt: "2026-09-01T00:00:00.000Z",
    completedAt: completed ? "2026-09-10T00:00:00.000Z" : null,
    course: {
      id: overrides.id,
      code: overrides.code,
      title: overrides.title,
      description: null,
      status: "published",
    },
    progress: {
      totalLessons: 4,
      mandatoryLessons: 3,
      completedLessons: completed ? 4 : 0,
      completedMandatory: completed ? 3 : 0,
      percent,
      completed,
    },
    ...rest,
  }
}

const activeOne = makeCourse({
  id: "c-active-1",
  title: "Workplace Safety",
  code: "SAFE-101",
  completed: false,
  percent: 25,
})
const activeTwo = makeCourse({
  id: "c-active-2",
  title: "Data Privacy",
  code: "PRIV-201",
  completed: false,
  percent: 0,
})
const doneOne = makeCourse({
  id: "c-done-1",
  title: "Onboarding Essentials",
  code: "ONB-101",
  completed: true,
  percent: 100,
})

afterEach(cleanup)

beforeEach(() => {
  mockCourses = [activeOne, activeTwo, doneOne]
})

describe("LearningHome status filters", () => {
  it("shows every enrolled course as a card with progress and status", () => {
    render(<LearningHome />)

    expect(screen.getByText("Workplace Safety")).toBeTruthy()
    expect(screen.getByText("Data Privacy")).toBeTruthy()
    expect(screen.getByText("Onboarding Essentials")).toBeTruthy()

    // Codes, progress bars, and status badges are present per card.
    expect(screen.getByText("SAFE-101")).toBeTruthy()
    expect(screen.getAllByRole("progressbar")).toHaveLength(3)

    const activeCard = screen
      .getByText("Workplace Safety")
      .closest('[data-slot="card"]') as HTMLElement
    expect(within(activeCard).getByText("Active")).toBeTruthy()
    expect(within(activeCard).getByText("Continue Course")).toBeTruthy()

    const doneCard = screen
      .getByText("Onboarding Essentials")
      .closest('[data-slot="card"]') as HTMLElement
    expect(within(doneCard).getByText("Completed")).toBeTruthy()
    expect(within(doneCard).getByText("Review Course")).toBeTruthy()
  })

  it("labels each filter chip with an accurate count", () => {
    render(<LearningHome />)

    const all = screen.getByRole("button", { name: /All/ })
    const inProgress = screen.getByRole("button", { name: /In progress/ })
    const completed = screen.getByRole("button", { name: /Completed/ })

    expect(within(all).getByText("3")).toBeTruthy()
    expect(within(inProgress).getByText("2")).toBeTruthy()
    expect(within(completed).getByText("1")).toBeTruthy()
  })

  it("filters to completed courses only", () => {
    render(<LearningHome />)

    fireEvent.click(screen.getByRole("button", { name: /Completed/ }))

    expect(screen.getByText("Onboarding Essentials")).toBeTruthy()
    expect(screen.queryByText("Workplace Safety")).toBeNull()
    expect(screen.queryByText("Data Privacy")).toBeNull()
  })

  it("filters to in-progress courses only", () => {
    render(<LearningHome />)

    fireEvent.click(screen.getByRole("button", { name: /In progress/ }))

    expect(screen.getByText("Workplace Safety")).toBeTruthy()
    expect(screen.getByText("Data Privacy")).toBeTruthy()
    expect(screen.queryByText("Onboarding Essentials")).toBeNull()
  })

  it("shows a filtered empty state when no course matches", () => {
    mockCourses = [doneOne]
    render(<LearningHome />)

    fireEvent.click(screen.getByRole("button", { name: /In progress/ }))

    expect(screen.getByText("No courses match this filter")).toBeTruthy()
    expect(screen.queryByText("Onboarding Essentials")).toBeNull()
  })
})
