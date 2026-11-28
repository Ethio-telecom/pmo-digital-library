import { MEDIA_ALLOWED_MIME, MEDIA_KIND_LABELS } from "@et/contracts"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  ImageIcon,
  MusicIcon,
  PaperclipIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
import type { Lesson } from "./courses-api"
import {
  attachResource,
  type CourseResource,
  courseQueryOptions,
  deleteResource,
  updateResource,
  uploadResourceFile,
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
  const resources =
    course?.modules
      .flatMap((module) => module.lessons)
      .find((row) => row.id === lesson.id)?.resources ??
    lesson.resources ??
    []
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
