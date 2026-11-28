import { MEDIA_ALLOWED_MIME, MEDIA_KIND_LABELS } from "@et/contracts"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  CaptionsIcon,
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  ImageIcon,
  MusicIcon,
  PaperclipIcon,
  Trash2Icon,
  UploadIcon,
  VideoIcon,
} from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Can } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import type { Lesson, LessonVideo } from "./courses-api"
import {
  attachResource,
  attachVideo,
  type CourseResource,
  courseQueryOptions,
  deleteResource,
  removeVideo,
  updateResource,
  uploadCaptionFile,
  uploadRenditionFile,
  uploadResourceFile,
  uploadVideoFile,
} from "./courses-api"

type Kind = CourseResource["kind"]

const KIND_ICONS = {
  document: FileTextIcon,
  audio: MusicIcon,
  image: ImageIcon,
} as const

const KIND_OPTIONS: Kind[] = ["document", "audio", "image"]

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Attached materials for a saved lesson: upload, toggle download/view-only, remove. */
export function LessonMaterials({
  lesson,
  courseId,
  structureLocked,
}: Readonly<{ lesson: Lesson; courseId: string; structureLocked: boolean }>) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<Kind>("document")
  const [downloadAllowed, setDownloadAllowed] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["courses"] })

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const objectKey = await uploadResourceFile(lesson.id, {
        kind,
        file,
        contentType: file.type,
      })
      return attachResource(lesson.id, {
        objectKey,
        kind,
        title: file.name,
        downloadAllowed,
      })
    },
    onSuccess: async (resource) => {
      await invalidate()
      toast.success(t("Material added"), { description: resource.title })
      if (fileRef.current) fileRef.current.value = ""
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to add material")
      ),
  })

  const toggleDownload = useMutation({
    mutationFn: (resource: CourseResource) =>
      updateResource(resource.id, {
        downloadAllowed: !resource.downloadAllowed,
      }),
    onSuccess: invalidate,
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to update material")
      ),
  })

  const remove = useMutation({
    mutationFn: (resourceId: string) => deleteResource(resourceId),
    onSuccess: invalidate,
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to remove material")
      ),
  })

  // Read resources from the live course query (not the stale `lesson` prop captured
  // when the dialog opened) so add/toggle/remove refresh the list immediately after
  // the mutation invalidates `["courses"]`.
  const { data: course } = useQuery(courseQueryOptions(courseId))
  const liveLesson = course?.modules
    .flatMap((module) => module.lessons)
    .find((row) => row.id === lesson.id)
  const resources = liveLesson?.resources ?? lesson.resources ?? []
  const video = liveLesson?.video ?? lesson.video ?? null
  const busy = upload.isPending || toggleDownload.isPending || remove.isPending

  function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    upload.mutate(file)
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3">
      <div className="flex items-center gap-2 text-sm font-medium">
        <PaperclipIcon className="size-4 text-muted-foreground" />
        {t("Materials")}
      </div>

      <LessonVideoPanel
        lesson={lesson}
        video={video}
        structureLocked={structureLocked}
      />

      {structureLocked ? (
        <p className="text-xs text-muted-foreground">
          {t("Materials are locked because this course has enrollments.")}
        </p>
      ) : null}

      {resources.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("No materials attached yet.")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {resources.map((resource) => {
            const Icon = KIND_ICONS[resource.kind]
            return (
              <li
                key={resource.id}
                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate text-sm">{resource.title}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatBytes(resource.sizeBytes)}
                  </span>
                  {resource.downloadAllowed ? (
                    <Badge variant="outline" className="text-xs">
                      {t("Downloadable")}
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="text-xs text-muted-foreground"
                    >
                      {t("View only")}
                    </Badge>
                  )}
                </div>
                <Can I="update" a="Course">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={structureLocked || busy}
                      aria-label={
                        resource.downloadAllowed
                          ? t("Make view-only")
                          : t("Allow download")
                      }
                      title={
                        resource.downloadAllowed
                          ? t("Make view-only")
                          : t("Allow download")
                      }
                      onClick={() => toggleDownload.mutate(resource)}
                    >
                      {resource.downloadAllowed ? (
                        <EyeIcon />
                      ) : (
                        <DownloadIcon />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={structureLocked || busy}
                      aria-label={t("Remove material")}
                      onClick={() => remove.mutate(resource.id)}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                </Can>
              </li>
            )
          })}
        </ul>
      )}

      <Can I="update" a="Course">
        {structureLocked ? null : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={kind}
                onValueChange={(value) => setKind(value as Kind)}
                items={KIND_OPTIONS.map((option) => ({
                  value: option,
                  label: t(MEDIA_KIND_LABELS[option]),
                }))}
              >
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {KIND_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {t(MEDIA_KIND_LABELS[option])}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <label
                htmlFor="resource-download-allowed"
                className="flex items-center gap-2 text-sm"
              >
                <Checkbox
                  id="resource-download-allowed"
                  checked={downloadAllowed}
                  onCheckedChange={(checked) =>
                    setDownloadAllowed(checked === true)
                  }
                />
                {t("Allow download")}
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept={MEDIA_ALLOWED_MIME[kind].join(",")}
                disabled={busy}
                onChange={handleFile}
                className="text-sm file:mr-2 file:rounded-md file:border file:bg-transparent file:px-2 file:py-1 file:text-sm"
              />
              {upload.isPending ? (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <UploadIcon className="size-3 animate-pulse" />
                  {t("Uploading...")}
                </span>
              ) : null}
            </div>
          </div>
        )}
      </Can>
    </div>
  )
}

/**
 * Authoring panel for a lesson's single video: upload/replace/remove, plus
 * optional subtitle tracks and alternate resolutions. Disabled once the course
 * has enrollments (media lock, BR-017). Reads the live video from the course query.
 */
function LessonVideoPanel({
  lesson,
  video,
  structureLocked,
}: Readonly<{
  lesson: Lesson
  video: LessonVideo | null
  structureLocked: boolean
}>) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const captionRef = useRef<HTMLInputElement>(null)
  const renditionRef = useRef<HTMLInputElement>(null)
  const [captionLang, setCaptionLang] = useState("en")
  const [captionLabel, setCaptionLabel] = useState("English")
  const [renditionLabel, setRenditionLabel] = useState("720p")
  const [renditionHeight, setRenditionHeight] = useState(720)

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["courses"] })

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const objectKey = await uploadVideoFile(lesson.id, file, file.type)
      return attachVideo(lesson.id, { objectKey })
    },
    onSuccess: async () => {
      await invalidate()
      toast.success(t("Video attached"))
      if (fileRef.current) fileRef.current.value = ""
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to attach video")
      ),
  })

  const remove = useMutation({
    mutationFn: () => removeVideo(lesson.id),
    onSuccess: async () => {
      await invalidate()
      toast.success(t("Video removed"))
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to remove video")
      ),
  })

  const addCaption = useMutation({
    mutationFn: (file: File) =>
      uploadCaptionFile(lesson.id, {
        language: captionLang.trim(),
        label: captionLabel.trim(),
        file,
      }),
    onSuccess: async () => {
      await invalidate()
      toast.success(t("Subtitle track added"))
      if (captionRef.current) captionRef.current.value = ""
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to add subtitle")
      ),
  })

  const addRendition = useMutation({
    mutationFn: (file: File) =>
      uploadRenditionFile(lesson.id, {
        label: renditionLabel.trim(),
        heightPx: renditionHeight,
        file,
      }),
    onSuccess: async () => {
      await invalidate()
      toast.success(t("Resolution added"))
      if (renditionRef.current) renditionRef.current.value = ""
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to add resolution")
      ),
  })

  const busy =
    upload.isPending ||
    remove.isPending ||
    addCaption.isPending ||
    addRendition.isPending

  return (
    <div className="flex flex-col gap-2 rounded-md border border-dashed p-2.5">
      <div className="flex items-center gap-2 text-sm font-medium">
        <VideoIcon className="size-4 text-muted-foreground" />
        {t("Video")}
      </div>

      {video ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm">{video.mimeType}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatBytes(video.sizeBytes)}
            </span>
            <Badge variant="outline" className="text-xs">
              {video.completionThresholdPercent}% {t("to complete")}
            </Badge>
            {video.captionCount > 0 ? (
              <Badge variant="outline" className="text-xs">
                <CaptionsIcon className="size-3" />
                {video.captionCount}
              </Badge>
            ) : null}
            {video.renditions.map((rendition) => (
              <Badge key={rendition.id} variant="outline" className="text-xs">
                {rendition.label}
              </Badge>
            ))}
          </div>
          <Can I="update" a="Course">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={structureLocked || busy}
              aria-label={t("Remove video")}
              title={t("Remove video")}
              onClick={() => remove.mutate()}
            >
              <Trash2Icon />
            </Button>
          </Can>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {t("No video attached yet.")}
        </p>
      )}

      <Can I="update" a="Course">
        {structureLocked ? null : (
          <div className="flex flex-col gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) upload.mutate(file)
              }}
              className="text-sm file:mr-2 file:rounded-md file:border file:bg-transparent file:px-2 file:py-1 file:text-sm"
            />
            {upload.isPending ? (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <UploadIcon className="size-3 animate-pulse" />
                {t("Uploading video...")}
              </span>
            ) : null}

            {video ? (
              <div className="grid gap-2 border-t pt-2 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="caption-file"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    {t("Subtitle (.vtt)")}
                  </label>
                  <div className="flex items-center gap-1">
                    <Input
                      aria-label={t("Language")}
                      value={captionLang}
                      onChange={(event) => setCaptionLang(event.target.value)}
                      className="h-8 w-16"
                      placeholder="en"
                    />
                    <Input
                      aria-label={t("Track label")}
                      value={captionLabel}
                      onChange={(event) => setCaptionLabel(event.target.value)}
                      className="h-8"
                      placeholder="English"
                    />
                  </div>
                  <input
                    id="caption-file"
                    ref={captionRef}
                    type="file"
                    accept="text/vtt,.vtt"
                    disabled={busy}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) addCaption.mutate(file)
                    }}
                    className="text-xs file:mr-2 file:rounded-md file:border file:bg-transparent file:px-2 file:py-1 file:text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="rendition-file"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    {t("Resolution")}
                  </label>
                  <div className="flex items-center gap-1">
                    <Input
                      aria-label={t("Label")}
                      value={renditionLabel}
                      onChange={(event) =>
                        setRenditionLabel(event.target.value)
                      }
                      className="h-8"
                      placeholder="720p"
                    />
                    <Input
                      aria-label={t("Height (px)")}
                      type="number"
                      value={renditionHeight}
                      onChange={(event) =>
                        setRenditionHeight(Number(event.target.value) || 0)
                      }
                      className="h-8 w-20"
                    />
                  </div>
                  <input
                    id="rendition-file"
                    ref={renditionRef}
                    type="file"
                    accept="video/mp4"
                    disabled={busy}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) addRendition.mutate(file)
                    }}
                    className="text-xs file:mr-2 file:rounded-md file:border file:bg-transparent file:px-2 file:py-1 file:text-xs"
                  />
                </div>
              </div>
            ) : null}
          </div>
        )}
      </Can>
    </div>
  )
}
