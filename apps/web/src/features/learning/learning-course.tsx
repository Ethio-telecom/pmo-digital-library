import { useSuspenseQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import {
  CheckCircle2Icon,
  ChevronRightIcon,
  ListChecksIcon,
} from "lucide-react"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { learnerCourseQueryOptions } from "@/features/enrollments"
import type {
  LearnerCourse,
  LearnerLesson,
} from "@/features/enrollments/enrollments-api"
import { useI18n } from "@/features/i18n/i18n-provider"
import { cn } from "@/lib/utils"
import { ProgressBar } from "./learning-home"

/** The learner course player: module/lesson navigation and lesson content. */
export function LearningCourse({ courseId }: { courseId: string }) {
  const { t } = useI18n()
  const { data: course } = useSuspenseQuery(learnerCourseQueryOptions(courseId))
  const lessons = course.modules.flatMap((mod) => mod.lessons)
  const [selectedId, setSelectedId] = useState<string | null>(
    lessons[0]?.id ?? null
  )
  const selected =
    lessons.find((lesson) => lesson.id === selectedId) ?? lessons[0]

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-2 pb-6 lg:px-6">
      <nav className="flex items-center gap-1 text-sm text-muted-foreground">
        <Link to="/learning" className="hover:text-foreground">
          {t("My Learning")}
        </Link>
        <ChevronRightIcon className="size-4" />
        <span className="text-foreground">{course.title}</span>
      </nav>

      <CoursePlayerHeader course={course} />

      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <CourseOutline
          course={course}
          selectedId={selected?.id ?? null}
          onSelect={setSelectedId}
        />
        <LessonBody lesson={selected} />
      </div>
    </div>
  )
}

function CoursePlayerHeader({ course }: { course: LearnerCourse }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-heading text-xl font-semibold tracking-tight break-words">
            {course.title}
          </h1>
          <span className="text-xs text-muted-foreground tabular-nums">
            {course.code}
          </span>
        </div>
        {course.enrollment.status === "completed" ? (
          <Badge
            variant="outline"
            className="text-emerald-600 dark:text-emerald-400"
          >
            {t("Completed")}
          </Badge>
        ) : (
          <Badge variant="outline" className="text-sky-600 dark:text-sky-400">
            {t("Active")}
          </Badge>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <ProgressBar percent={course.progress.percent} />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {course.progress.completedLessons}/{course.progress.totalLessons}{" "}
            {t("lessons")}
          </span>
          <span className="tabular-nums">{course.progress.percent}%</span>
        </div>
      </div>
    </div>
  )
}

function CourseOutline({
  course,
  selectedId,
  onSelect,
}: {
  course: LearnerCourse
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const { t } = useI18n()
  return (
    <aside className="flex flex-col gap-4 rounded-lg border p-3">
      {course.modules.map((mod) => (
        <div key={mod.id} className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2 px-1">
            <span className="flex size-5 items-center justify-center rounded-full bg-muted text-[0.7rem] font-medium tabular-nums">
              {mod.position}
            </span>
            <span className="text-sm font-medium">{mod.title}</span>
          </div>
          <ul className="flex flex-col">
            {mod.lessons.map((lesson) => (
              <li key={lesson.id}>
                <button
                  type="button"
                  onClick={() => onSelect(lesson.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted",
                    selectedId === lesson.id && "bg-muted font-medium"
                  )}
                >
                  <ListChecksIcon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">
                    {lesson.title}
                  </span>
                  {lesson.isMandatory ? null : (
                    <span className="text-xs text-muted-foreground">
                      {t("Optional")}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </aside>
  )
}

function LessonBody({ lesson }: { lesson?: LearnerLesson }) {
  const { t } = useI18n()
  if (!lesson) {
    return (
      <section className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        {t("This course has no lessons yet.")}
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg border p-5">
      <div className="flex flex-wrap items-center gap-2">
        <CheckCircle2Icon className="size-5 text-muted-foreground" />
        <h2 className="font-heading text-lg font-semibold">{lesson.title}</h2>
        <Badge variant="outline" className="text-xs">
          {lesson.isMandatory ? t("Mandatory") : t("Optional")}
        </Badge>
        {lesson.requireSequential ? (
          <Badge variant="outline" className="text-xs">
            {t("Sequential")}
          </Badge>
        ) : null}
      </div>
      <div className="text-sm leading-6 whitespace-pre-wrap text-foreground/90 [overflow-wrap:anywhere]">
        {lesson.content || t("No content for this lesson.")}
      </div>
      <p className="text-xs text-muted-foreground">
        {t("Lesson completion tracking is enabled in the progress step.")}
      </p>
    </section>
  )
}
