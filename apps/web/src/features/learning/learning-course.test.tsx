import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { LearnerCourse, LearnerLesson } from "@/features/enrollments"
import { LearningCourse } from "./learning-course"

function makeLesson(
  overrides: Partial<LearnerLesson> & {
    id: string
    title: string
    position: number
    completed: boolean
    locked: boolean
    isMandatory: boolean
  }
): LearnerLesson {
  return {
    moduleId: "m-1",
    content: "Lesson body",
    requireSequential: true,
    completedAt: overrides.completed ? "2026-09-01T00:00:00.000Z" : null,
    hasVideo: false,
    videoPercent: 0,
    ...overrides,
  }
}

const LESSONS: LearnerLesson[] = [
  makeLesson({
    id: "l-1",
    title: "Our Mission and Values",
    position: 1,
    completed: true,
    locked: false,
    isMandatory: true,
  }),
  makeLesson({
    id: "l-2",
    title: "Your First-Week Checklist",
    position: 2,
    completed: false,
    locked: false,
    isMandatory: true,
  }),
  makeLesson({
    id: "l-3",
    title: "Optional Extra",
    position: 3,
    completed: false,
    locked: true,
    isMandatory: false,
  }),
]

const COURSE: LearnerCourse = {
  id: "c-1",
  code: "ONB-101",
  title: "Welcome to the Team",
  description: null,
  enrollment: {
    id: "e-1",
    status: "active",
    enrolledAt: "2026-09-01T00:00:00.000Z",
    completedAt: null,
  },
  certificate: null,
  modules: [
    {
      id: "m-1",
      title: "Getting Started",
      position: 1,
      lessons: LESSONS,
    },
  ],
  progress: {
    totalLessons: 3,
    mandatoryLessons: 2,
    completedLessons: 1,
    completedMandatory: 1,
    percent: 33,
    completed: false,
  },
}

/** Mutable fixture so individual tests can swap in a video lesson. */
const courseState = { current: COURSE }

/** Mutable lesson-media fixture so tests can exercise the video player. */
const mediaState: { current: { video: unknown; resources: unknown[] } } = {
  current: { video: null, resources: [] },
}

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSuspenseQuery: () => ({ data: courseState.current }),
  useQuery: () => ({
    data: mediaState.current,
    isLoading: false,
  }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}))

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }))

afterEach(cleanup)

beforeEach(() => {
  courseState.current = COURSE
  mediaState.current = { video: null, resources: [] }
})

const outline = () => screen.getByRole("complementary") as HTMLElement

describe("LearningCourse player structure", () => {
  it("opens a Contents rail with per-module progress", () => {
    render(<LearningCourse courseId="c-1" />)

    expect(
      within(outline()).getByRole("heading", { name: "Contents" })
    ).toBeTruthy()
    const progress = screen.getByTitle("Module progress")
    expect(progress.textContent).toContain("1/3")
    expect(progress.textContent).toContain("lessons")
  })

  it("shows Mandatory / Optional and Sequential requirement chips per lesson", () => {
    render(<LearningCourse courseId="c-1" />)

    const rail = within(outline())
    // l-1 and l-2 are Mandatory, l-3 Optional; all require sequential.
    expect(rail.getAllByText("Mandatory")).toHaveLength(2)
    expect(rail.getByText("Optional")).toBeTruthy()
    expect(rail.getAllByText("Sequential")).toHaveLength(3)
  })

  it("marks the locked lesson with an accessible label", () => {
    render(<LearningCourse courseId="c-1" />)

    const rail = within(outline())
    expect(rail.getByLabelText("Locked")).toBeTruthy()
  })

  it("resumes at the first incomplete unlocked lesson with a cue", () => {
    render(<LearningCourse courseId="c-1" />)

    // l-2 is the first incomplete, unlocked lesson → selected + resume cue.
    expect(
      screen.getByRole("heading", { name: "Your First-Week Checklist" })
    ).toBeTruthy()
    expect(screen.getByText("Resuming where you left off")).toBeTruthy()
  })

  it("moves between lessons with Previous/Next and disables at the bounds", () => {
    render(<LearningCourse courseId="c-1" />)

    const previous = () =>
      screen.getByRole("button", { name: /Previous/ }) as HTMLButtonElement
    const next = () =>
      screen.getByRole("button", { name: /Next/ }) as HTMLButtonElement

    // Start on l-2 (middle): both controls enabled.
    expect(previous().disabled).toBe(false)
    expect(next().disabled).toBe(false)

    // Go back to the first lesson: Previous disables, resume cue clears.
    fireEvent.click(previous())
    expect(
      screen.getByRole("heading", { name: "Our Mission and Values" })
    ).toBeTruthy()
    expect(previous().disabled).toBe(true)
    expect(screen.queryByText("Resuming where you left off")).toBeNull()

    // Forward through l-2 to l-3 (the locked one): Next disables at the end.
    fireEvent.click(next())
    fireEvent.click(next())
    expect(screen.getByRole("heading", { name: "Optional Extra" })).toBeTruthy()
    expect(next().disabled).toBe(true)
  })

  it("does not bypass the lock: a locked lesson shows no completion action", () => {
    render(<LearningCourse courseId="c-1" />)

    // Navigate to the locked lesson.
    fireEvent.click(screen.getByRole("button", { name: /Next/ }))

    expect(
      screen.getByText("Complete the earlier lessons to unlock this one.")
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Mark complete/ })).toBeNull()
  })

  it("shows a Mark complete action on an unlocked incomplete text lesson", () => {
    render(<LearningCourse courseId="c-1" />)

    expect(screen.getByRole("button", { name: /Mark complete/ })).toBeTruthy()
  })

  it("hides Mark complete for video lessons and prompts to watch", () => {
    const videoLessons: LearnerLesson[] = [
      makeLesson({
        id: "l-1",
        title: "Our Mission and Values",
        position: 1,
        completed: true,
        locked: false,
        isMandatory: true,
      }),
      makeLesson({
        id: "l-2",
        title: "Your First-Week Checklist",
        position: 2,
        completed: false,
        locked: false,
        isMandatory: true,
        hasVideo: true,
      }),
      makeLesson({
        id: "l-3",
        title: "Optional Extra",
        position: 3,
        completed: false,
        locked: true,
        isMandatory: false,
      }),
    ]
    courseState.current = {
      ...COURSE,
      modules: [{ ...COURSE.modules[0]!, lessons: videoLessons }],
    }

    render(<LearningCourse courseId="c-1" />)

    expect(screen.queryByRole("button", { name: /Mark complete/ })).toBeNull()
    expect(screen.getByText("Watch the video to complete")).toBeTruthy()
  })
})

describe("LessonVideoPlayer controls", () => {
  function withVideo() {
    courseState.current = {
      ...COURSE,
      modules: [
        {
          ...COURSE.modules[0]!,
          lessons: [
            makeLesson({
              id: "l-1",
              title: "Our Mission and Values",
              position: 1,
              completed: false,
              locked: false,
              isMandatory: true,
              hasVideo: true,
            }),
          ],
        },
      ],
    }
    mediaState.current = {
      video: {
        streamUrl: "/api/v1/media/stream",
        mimeType: "video/mp4",
        durationSeconds: 120,
        completionThresholdPercent: 90,
        lastPositionSeconds: 0,
        percent: 0,
        captions: [{ language: "en", label: "English", url: "/captions.vtt" }],
        renditions: [],
      },
      resources: [],
    }
  }

  it("renders the custom course-player controls", () => {
    withVideo()
    render(<LearningCourse courseId="c-1" />)

    // Center + bar play controls, skip, volume, speed, captions, fullscreen.
    expect(
      screen.getAllByRole("button", { name: "Play" }).length
    ).toBeGreaterThan(0)
    expect(
      screen.getByRole("button", { name: "Rewind 10 seconds" })
    ).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "Forward 10 seconds" })
    ).toBeTruthy()
    expect(screen.getByRole("button", { name: "Playback speed" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Captions" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Fullscreen" })).toBeTruthy()
  })

  it("changes playback speed when a preset is chosen", () => {
    withVideo()
    render(<LearningCourse courseId="c-1" />)

    fireEvent.click(screen.getByRole("button", { name: "Playback speed" }))
    const fast = screen.getByRole("menuitemradio", { name: /1\.5×/ })
    fireEvent.click(fast)

    // The trigger now reflects the selected rate.
    expect(
      screen.getByRole("button", { name: "Playback speed" }).textContent
    ).toContain("1.5×")
  })
})
