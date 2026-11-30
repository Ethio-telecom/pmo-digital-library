import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { PlusIcon, XIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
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
import {
  type CourseDetail,
  coursePageQueryOptions,
  setCoursePrerequisites,
} from "./courses-api"

/** Editor for courses that must be completed before enrolling in this course. */
export function CoursePrerequisites({ course }: { course: CourseDetail }) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const [addId, setAddId] = useState<string | null>(null)
  const { data: catalog } = useSuspenseQuery(
    coursePageQueryOptions({ page: 1, perPage: 100 })
  )

  const selectedIds = course.prerequisites.map((item) => item.id)
  const options = catalog.items.filter(
    (item) => item.id !== course.id && !selectedIds.includes(item.id)
  )

  const save = useMutation({
    mutationFn: (prerequisiteCourseIds: string[]) =>
      setCoursePrerequisites(course.id, { prerequisiteCourseIds }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["courses"] })
      setAddId(null)
      toast.success(t("Prerequisites updated"))
    },
    onError: (error) =>
      toast.error(
        error instanceof Error
          ? error.message
          : t("Unable to update prerequisites")
      ),
  })

  const optionItems = options.map((item) => ({
    value: item.id,
    label: `${item.code} — ${item.title}`,
  }))

  return (
    <div className="flex flex-col gap-3 px-4 lg:px-6">
      <p className="text-sm text-muted-foreground">
        {t(
          "Learners must complete these courses before they can enroll or request enrollment."
        )}
      </p>

      {course.prerequisites.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("No prerequisites.")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {course.prerequisites.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-md border px-3 py-2"
            >
              <span className="min-w-0 truncate text-sm">
                <span className="font-medium tabular-nums">{item.code}</span>
                <span className="text-muted-foreground"> — {item.title}</span>
              </span>
              <Can I="update" a="Course">
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={save.isPending}
                  aria-label={t("Remove prerequisite")}
                  onClick={() =>
                    save.mutate(selectedIds.filter((id) => id !== item.id))
                  }
                >
                  <XIcon />
                </Button>
              </Can>
            </li>
          ))}
        </ul>
      )}

      <Can I="update" a="Course">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1">
            <Select
              items={optionItems}
              value={addId}
              onValueChange={(value) => setAddId(value)}
            >
              <SelectTrigger className="w-full min-w-0">
                <SelectValue placeholder={t("Select a course")} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {optionItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={!addId || save.isPending}
            onClick={() => {
              if (!addId) return
              save.mutate([...selectedIds, addId])
            }}
          >
            <PlusIcon data-icon="inline-start" />
            {t("Add")}
          </Button>
        </div>
      </Can>
    </div>
  )
}
