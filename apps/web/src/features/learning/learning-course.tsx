import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import {
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
  ImageIcon,
  ListIcon,
  LockIcon,
  MusicIcon,
  PaperclipIcon,
  PlayCircleIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { LearningAssessmentsPanel } from "@/features/assessments/learning-assessment"
import { LearningAssignmentsPanel } from "@/features/assignments/learning-assignment"
import { getCertificatePdfUrl } from "@/features/certificates"
import {
  completeLesson,
  getResourceUrl,
  learnerCourseQueryOptions,
  lessonMediaQueryOptions,
  recordVideoProgress,
} from "@/features/enrollments"
import type {
  LearnerCertificate,
  LearnerCourse,
  LearnerLesson,
  LearnerResource,
} from "@/features/enrollments/enrollments-api"
import { useI18n } from "@/features/i18n/i18n-provider"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"
import { ProgressBar } from "./learning-home"

/** The learner course player: module/lesson navigation, content and completion. */
export function LearningCourse({ courseId }: Readonly<{ courseId: string }>) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const isMobile = useIsMobile()
  const { data: course } = useSuspenseQuery(learnerCourseQueryOptions(courseId))
  const lessons = course.modules.flatMap((mod) => mod.lessons)
  const [selectedId, setSelectedId] = useState<string | null>(
    lessons.find((lesson) => !lesson.completed && !lesson.locked)?.id ??
      lessons[0]?.id ??
      null
  )
  // The lesson the learner resumes at on open (first incomplete, unlocked one).
  // Captured once so the "resuming" cue shows only at that resumed lesson.
  const [resumeLessonId] = useState(
    () =>
      lessons.find((lesson) => !lesson.completed && !lesson.locked)?.id ?? null
  )
  // Contents open by default on desktop; closed (overlay) on mobile.
  const [contentsOpen, setContentsOpen] = useState(!isMobile)

  useEffect(() => {
    setContentsOpen(!isMobile)
  }, [isMobile])

  const selected =
    lessons.find((lesson) => lesson.id === selectedId) ?? lessons[0]
  const selectedIndex = selected
    ? lessons.findIndex((lesson) => lesson.id === selected.id)
    : -1
  const prevLesson = selectedIndex > 0 ? lessons[selectedIndex - 1] : undefined
  const nextLesson =
    selectedIndex >= 0 && selectedIndex < lessons.length - 1
      ? lessons[selectedIndex + 1]
      : undefined

  // Shared by Mark complete and video-threshold auto-complete: refresh, toast,
  // then move to the next incomplete unlocked lesson.
  function handleLessonCompleted(result: {
    lessonId: string
    completed: boolean
  }) {
    void queryClient.invalidateQueries({ queryKey: ["learning"] })
    if (result.completed) {
      toast.success(t("Course completed"))
    } else {
      toast.success(t("Lesson completed"))
    }
    const completedIndex = lessons.findIndex(
      (lesson) => lesson.id === result.lessonId
    )
    const next =
      lessons
        .slice(completedIndex + 1)
        .find((lesson) => !lesson.completed && !lesson.locked) ??
      lessons.find(
        (lesson) =>
          lesson.id !== result.lessonId && !lesson.completed && !lesson.locked
      )
    if (next) setSelectedId(next.id)
  }

  const complete = useMutation({
    mutationFn: (lessonId: string) => completeLesson(lessonId),
    onSuccess: (result) => handleLessonCompleted(result),
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to complete lesson")
      ),
  })

  function selectLesson(id: string) {
    setSelectedId(id)
    if (isMobile) setContentsOpen(false)
  }

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center gap-3 border-b px-3 py-2 sm:px-4">
        <Link
          to="/learning"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ChevronLeftIcon data-icon="inline-start" />
          <span className="hidden sm:inline">{t("My Learning")}</span>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading text-sm font-semibold tracking-tight sm:text-base">
            {course.title}
          </h1>
          <div className="mt-1 flex max-w-xs items-center gap-2">
            <ProgressBar percent={course.progress.percent} />
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {course.progress.percent}%
            </span>
          </div>
        </div>
        <Button
          type="button"
          variant={contentsOpen ? "secondary" : "outline"}
          size="sm"
          onClick={() => setContentsOpen((open) => !open)}
          aria-pressed={contentsOpen}
          aria-controls="course-contents"
        >
          <ListIcon data-icon="inline-start" />
          {t("Contents")}
        </Button>
      </header>

      {course.enrollment.status === "completed" ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 sm:px-4 dark:text-emerald-400">
          <CheckCircle2Icon className="size-4 shrink-0" />
          <span className="min-w-0">
            {t(
              "You have completed this course. All mandatory lessons are done."
            )}
          </span>
          {course.certificate ? (
            <CertificateBanner certificate={course.certificate} />
          ) : null}
        </div>
      ) : null}

      <div className="relative flex min-h-0 flex-1">
        {contentsOpen ? (
          <>
            {isMobile ? (
              <button
                type="button"
                className="absolute inset-0 z-20 bg-black/40"
                aria-label={t("Close contents")}
                onClick={() => setContentsOpen(false)}
              />
            ) : null}
            <CourseOutline
              course={course}
              selectedId={selected?.id ?? null}
              onSelect={selectLesson}
              onClose={() => setContentsOpen(false)}
              overlay={isMobile}
            />
          </>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
          <LessonBody
            lesson={selected}
            enrollmentCompleted={course.enrollment.status === "completed"}
            completing={complete.isPending}
            onComplete={() => selected && complete.mutate(selected.id)}
            onLessonCompleted={handleLessonCompleted}
            resuming={
              resumeLessonId !== null && selected?.id === resumeLessonId
            }
            prevLesson={prevLesson}
            nextLesson={nextLesson}
            onSelect={selectLesson}
          />

          {(course.assessments?.length ?? 0) > 0 ||
          (course.assignments?.length ?? 0) > 0 ? (
            <div className="flex flex-col gap-4 border-t px-4 py-6 sm:px-6">
              {(course.assessments?.length ?? 0) > 0 ? (
                <LearningAssessmentsPanel
                  assessments={course.assessments ?? []}
                />
              ) : null}
              {(course.assignments?.length ?? 0) > 0 ? (
                <LearningAssignmentsPanel
                  assignments={course.assignments ?? []}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/**
 * Shown once a course is completed: the certificate number's verification code,
 * with copy and a prefilled public verify link. The code is the value a holder
 * shares so anyone can verify the credential (CRT-006), so it must be visible.
 */
function CertificateBanner({
  certificate,
}: Readonly<{ certificate: LearnerCertificate }>) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(certificate.verificationCode)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard may be unavailable; the code stays visible to copy manually.
    }
  }

  return (
    <div className="ml-auto flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">
        {t("Verification code")}:
      </span>
      <span className="rounded bg-background/60 px-1.5 py-0.5 font-mono text-xs">
        {certificate.verificationCode}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={copy}
        aria-label={copied ? t("Copied") : t("Copy verification code")}
        title={copied ? t("Copied") : t("Copy verification code")}
      >
        {copied ? (
          <CheckIcon className="size-3" />
        ) : (
          <CopyIcon className="size-3" />
        )}
      </Button>
      <Link
        to="/certificates/verify"
        search={{ code: certificate.verificationCode }}
        className="text-xs font-medium text-primary hover:underline"
      >
        {t("Verify")}
      </Link>
      <Link
        to="/certificates"
        className="text-xs font-medium text-primary hover:underline"
      >
        {t("View certificates")}
      </Link>
      <Button
        type="button"
        variant="outline"
        size="xs"
        onClick={async () => {
          const tab = window.open(
            "about:blank",
            "_blank",
            "noopener,noreferrer"
          )
          try {
            const { url } = await getCertificatePdfUrl(certificate.id)
            if (tab) {
              tab.location.href = url
            } else {
              window.location.assign(url)
            }
          } catch (error) {
            tab?.close()
            toast.error(
              error instanceof Error
                ? error.message
                : t("Unable to download certificate PDF")
            )
          }
        }}
      >
        <DownloadIcon className="size-3" />
        {t("Download PDF")}
      </Button>
    </div>
  )
}

function CourseOutline({
  course,
  selectedId,
  onSelect,
  onClose,
  overlay,
}: Readonly<{
  course: LearnerCourse
  selectedId: string | null
  onSelect: (id: string) => void
  onClose: () => void
  overlay: boolean
}>) {
  const { t } = useI18n()
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  function toggleModule(moduleId: string) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(moduleId)) next.delete(moduleId)
      else next.add(moduleId)
      return next
    })
  }

  return (
    <aside
      id="course-contents"
      className={cn(
        "flex w-80 shrink-0 flex-col border-r bg-background",
        overlay && "absolute inset-y-0 left-0 z-30 shadow-lg"
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2.5">
        <h2 className="text-sm font-semibold">{t("Contents")}</h2>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={onClose}
          aria-label={t("Close contents")}
        >
          <XIcon className="size-4" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
        {course.modules.map((mod) => {
          const isCollapsed = collapsed.has(mod.id)
          return (
            <div key={mod.id} className="flex flex-col">
              <button
                type="button"
                onClick={() => toggleModule(mod.id)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted"
                aria-expanded={!isCollapsed}
              >
                <ChevronDownIcon
                  className={cn(
                    "size-4 shrink-0 text-muted-foreground transition-transform",
                    isCollapsed && "-rotate-90"
                  )}
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {mod.position}. {mod.title}
                </span>
                <span
                  className="shrink-0 text-[0.7rem] text-muted-foreground tabular-nums"
                  title={t("Module progress")}
                >
                  {mod.lessons.filter((lesson) => lesson.completed).length}/
                  {mod.lessons.length} {t("lessons")}
                </span>
              </button>
              {isCollapsed ? null : (
                <ul className="flex flex-col">
                  {mod.lessons.map((lesson) => (
                    <li key={lesson.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(lesson.id)}
                        className={cn(
                          "flex w-full items-start gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-muted",
                          selectedId === lesson.id && "bg-muted font-medium"
                        )}
                      >
                        {lesson.completed ? (
                          <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : lesson.locked ? (
                          <LockIcon
                            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                            aria-label={t("Locked")}
                          />
                        ) : selectedId === lesson.id ? (
                          <PlayCircleIcon className="mt-0.5 size-4 shrink-0 text-foreground" />
                        ) : (
                          <CircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              "block truncate",
                              lesson.completed &&
                                "text-muted-foreground line-through"
                            )}
                          >
                            {lesson.title}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.65rem] tracking-wide text-muted-foreground uppercase">
                            {lesson.hasVideo && !lesson.completed ? (
                              <span
                                className="inline-flex items-center gap-1 normal-case tabular-nums"
                                title={t("Video watched")}
                              >
                                <PlayCircleIcon className="size-3 shrink-0" />
                                {lesson.videoPercent > 0
                                  ? `${lesson.videoPercent}%`
                                  : t("Video")}
                              </span>
                            ) : null}
                            <span
                              className={cn(
                                "font-medium",
                                lesson.isMandatory
                                  ? "text-foreground/70"
                                  : "text-muted-foreground"
                              )}
                            >
                              {lesson.isMandatory
                                ? t("Mandatory")
                                : t("Optional")}
                            </span>
                            {lesson.requireSequential ? (
                              <span className="text-muted-foreground/80">
                                {t("Sequential")}
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </aside>
  )
}

function LessonBody({
  lesson,
  enrollmentCompleted,
  completing,
  onComplete,
  onLessonCompleted,
  resuming,
  prevLesson,
  nextLesson,
  onSelect,
}: Readonly<{
  lesson?: LearnerLesson
  enrollmentCompleted: boolean
  completing: boolean
  onComplete: () => void
  onLessonCompleted: (result: {
    lessonId: string
    completed: boolean
  }) => void
  resuming: boolean
  prevLesson?: LearnerLesson
  nextLesson?: LearnerLesson
  onSelect: (id: string) => void
}>) {
  const { t } = useI18n()
  if (!lesson) {
    return (
      <section className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">
        {t("This course has no lessons yet.")}
      </section>
    )
  }

  return (
    <section className="flex flex-col">
      {lesson.locked || !lesson.hasVideo ? null : (
        <div className="bg-black">
          <div className="mx-auto w-full max-w-5xl">
            <LessonVideoPlayer
              key={lesson.id}
              lesson={lesson}
              onLessonCompleted={onLessonCompleted}
            />
          </div>
        </div>
      )}

      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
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

        {lesson.locked ? null : resuming && !lesson.hasVideo ? (
          <p className="flex items-center gap-1.5 rounded-md bg-muted/60 px-3 py-1.5 text-xs text-muted-foreground">
            <RotateCcwIcon className="size-3.5 shrink-0" />
            {t("Resuming where you left off")}
          </p>
        ) : null}

        {lesson.locked ? null : (
          <div className="text-sm leading-6 whitespace-pre-wrap text-foreground/90 wrap-anywhere">
            {lesson.content || t("No content for this lesson.")}
          </div>
        )}

        {lesson.locked ? null : <LessonResources lessonId={lesson.id} />}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <div className="flex items-center">
            {lesson.completed ? (
              <span className="flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400">
                <CheckCircle2Icon className="size-4" />
                {t("Completed")}
                {lesson.completedAt ? (
                  <span className="text-xs text-muted-foreground">
                    {new Date(lesson.completedAt).toLocaleDateString()}
                  </span>
                ) : null}
              </span>
            ) : lesson.locked ? (
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <LockIcon className="size-4" />
                {t("Complete the earlier lessons to unlock this one.")}
              </span>
            ) : enrollmentCompleted ? (
              <span className="text-sm text-muted-foreground">
                {t("This course is already completed.")}
              </span>
            ) : lesson.hasVideo ? (
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <PlayCircleIcon className="size-4 shrink-0" />
                {t("Watch the video to complete")}
              </span>
            ) : (
              <Button size="sm" disabled={completing} onClick={onComplete}>
                <CheckCircle2Icon data-icon="inline-start" />
                {completing ? t("Saving...") : t("Mark complete")}
              </Button>
            )}
          </div>
          <nav
            className="flex items-center gap-2"
            aria-label={t("Lesson navigation")}
          >
            <Button
              variant="outline"
              size="sm"
              disabled={!prevLesson}
              onClick={() => prevLesson && onSelect(prevLesson.id)}
            >
              <ChevronLeftIcon data-icon="inline-start" />
              {t("Previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!nextLesson}
              onClick={() => nextLesson && onSelect(nextLesson.id)}
            >
              {t("Next")}
              <ChevronRightIcon data-icon="inline-end" />
            </Button>
          </nav>
        </div>
      </div>
    </section>
  )
}

const RESOURCE_ICONS = {
  document: FileTextIcon,
  audio: MusicIcon,
  image: ImageIcon,
} as const

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** `m:ss` (or `h:mm:ss`) for a resume cue. */
function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  const mm = hours > 0 ? String(minutes).padStart(2, "0") : String(minutes)
  const ss = String(secs).padStart(2, "0")
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}

/**
 * The lesson's video (if any): an inline player streaming from a signed,
 * range-capable URL, with subtitle tracks and a resolution selector when the
 * source provides them (no transcoding; only instructor-uploaded tracks appear).
 * A view-only video exposes no download affordance (BR-021).
 *
 * Playback is remembered: the last watched position is restored on open, the
 * position/watched progress is posted (throttled) while playing and on pause /
 * seek / tab-hide, and crossing the video's completion threshold completes the
 * lesson via the same completion flow the "Mark complete" button uses.
 */
function LessonVideoPlayer({
  lesson,
  onLessonCompleted,
}: Readonly<{
  lesson: LearnerLesson
  onLessonCompleted: (result: {
    lessonId: string
    completed: boolean
  }) => void
}>) {
  const { t } = useI18n()
  const { data } = useQuery(lessonMediaQueryOptions(lesson.id))
  const video = data?.video ?? null
  const [renditionLabel, setRenditionLabel] = useState<string>("")
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const lastSentRef = useRef(0)
  const onLessonCompletedRef = useRef(onLessonCompleted)
  onLessonCompletedRef.current = onLessonCompleted
  const initialPercent = video?.percent ?? 0

  // Post the current position (rounded). Ordinary ticks skip duplicates; force
  // (video ended) always posts using duration so threshold completion cannot be
  // dropped when the last pause/tick already used the same floored second.
  // Errors are ignored: the next tick retries; a dropped ping must never stop playback.
  const sendProgress = useRef((opts?: { force?: boolean }) => {
    const element = videoRef.current
    if (!element) return
    const durationKnown =
      Number.isFinite(element.duration) && element.duration > 0
    const positionSeconds = opts?.force
      ? Math.floor(
          durationKnown ? element.duration : element.currentTime
        )
      : Math.floor(element.currentTime)
    if (!opts?.force && positionSeconds === lastSentRef.current) return
    lastSentRef.current = positionSeconds
    recordVideoProgress(lesson.id, {
      positionSeconds,
      ...(durationKnown
        ? { durationSeconds: Math.round(element.duration) }
        : {}),
    })
      .then((result) => {
        // Threshold reached → same toast / advance path as Mark complete.
        if (result.lessonCompleted) {
          onLessonCompletedRef.current({
            lessonId: lesson.id,
            completed: result.completed,
          })
        }
      })
      .catch(() => undefined)
  })

  useEffect(() => {
    // Throttle: every ~15s of playback.
    const timer = window.setInterval(() => {
      const element = videoRef.current
      if (element && !element.paused) sendProgress.current()
    }, 15_000)
    // Flush on pause, seek completion, and when the tab is hidden/closed.
    const flush = () => sendProgress.current()
    const onVisibility = () => {
      if (document.visibilityState === "hidden") sendProgress.current()
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("pagehide", flush)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("pagehide", flush)
    }
  }, [])

  if (!video) return null

  const activeRendition = video.renditions.find(
    (rendition) => rendition.label === renditionLabel
  )
  const source = activeRendition?.url ?? video.streamUrl
  const resumeAt = video.lastPositionSeconds
  const startsMidway = resumeAt > 1

  return (
    <div className="flex flex-col">
      {startsMidway ? (
        <p className="flex items-center gap-1.5 bg-background px-4 py-2 text-xs text-muted-foreground sm:px-6">
          <RotateCcwIcon className="size-3.5" />
          {t("Resuming where you left off")} · {formatDuration(resumeAt)}
          {initialPercent > 0 ? ` (${initialPercent}%)` : ""}
        </p>
      ) : null}
      {/* biome-ignore lint/a11y/useMediaCaption: captions are optional; tracks render below when provided */}
      <video
        key={source}
        ref={videoRef}
        controls
        controlsList="nodownload noplaybackrate"
        disablePictureInPicture
        preload="metadata"
        className="aspect-video w-full bg-black"
        onLoadedMetadata={() => {
          // Restore the saved position once metadata (and duration) is known.
          const element = videoRef.current
          if (element && startsMidway) {
            const max = Number.isFinite(element.duration)
              ? element.duration - 1
              : resumeAt
            element.currentTime = Math.max(0, Math.min(resumeAt, max))
            lastSentRef.current = Math.floor(element.currentTime)
          }
        }}
        onPause={() => sendProgress.current()}
        onSeeked={() => sendProgress.current()}
        onEnded={() => sendProgress.current({ force: true })}
      >
        <source src={source} type={video.mimeType} />
        {video.captions.map((caption) => (
          <track
            key={caption.language}
            kind="subtitles"
            src={caption.url}
            srcLang={caption.language}
            label={caption.label}
            default={caption.language === video.captions[0]?.language}
          />
        ))}
        {t("Your browser does not support video playback.")}
      </video>
      {video.renditions.length > 1 ? (
        <div className="flex items-center gap-2 bg-background px-4 py-2 text-xs text-muted-foreground sm:px-6">
          <span>{t("Resolution")}</span>
          <Select
            value={renditionLabel || "__source__"}
            onValueChange={(value) =>
              setRenditionLabel(value === "__source__" ? "" : (value ?? ""))
            }
            items={[
              { value: "__source__", label: t("Source") },
              ...video.renditions.map((rendition) => ({
                value: rendition.label,
                label: `${rendition.label} (${rendition.heightPx}p)`,
              })),
            ]}
          >
            <SelectTrigger className="h-7 w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="__source__">{t("Source")}</SelectItem>
                {video.renditions.map((rendition) => (
                  <SelectItem key={rendition.label} value={rendition.label}>
                    {rendition.label} ({rendition.heightPx}p)
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  )
}

/**
 * The lesson's attached materials. Downloadable files open in a new tab; view-only
 * files request a short-lived inline URL and open it (no download link is offered).
 */
function LessonResources({ lessonId }: Readonly<{ lessonId: string }>) {
  const { t } = useI18n()
  const { data, isLoading } = useQuery(lessonMediaQueryOptions(lessonId))
  const resources = data?.resources ?? []

  if (isLoading || resources.length === 0) return null

  return (
    <div className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-center gap-2 text-sm font-medium">
        <PaperclipIcon className="size-4 text-muted-foreground" />
        {t("Materials")}
      </div>
      <ul className="flex flex-col divide-y rounded-md border">
        {resources.map((resource) => (
          <ResourceRow key={resource.id} resource={resource} />
        ))}
      </ul>
    </div>
  )
}

function ResourceRow({ resource }: Readonly<{ resource: LearnerResource }>) {
  const { t } = useI18n()
  const Icon = RESOURCE_ICONS[resource.kind]

  const open = useMutation({
    mutationFn: () => getResourceUrl(resource.id),
    onSuccess: ({ url }) => {
      window.open(url, "_blank", "noopener,noreferrer")
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to open material")
      ),
  })

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate text-sm">{resource.title}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatBytes(resource.sizeBytes)}
        </span>
        {resource.downloadAllowed ? null : (
          <Badge variant="outline" className="text-xs text-muted-foreground">
            {t("View only")}
          </Badge>
        )}
      </div>
      <Button
        variant="ghost"
        size="sm"
        disabled={open.isPending}
        onClick={() => open.mutate()}
      >
        {resource.downloadAllowed ? (
          <>
            <DownloadIcon data-icon="inline-start" />
            {t("Download")}
          </>
        ) : (
          <>
            <ExternalLinkIcon data-icon="inline-start" />
            {t("Open")}
          </>
        )}
      </Button>
    </li>
  )
}
