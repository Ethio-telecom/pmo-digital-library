import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ListChecksIcon,
  PlusIcon,
  SquarePenIcon,
  Trash2Icon,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Can } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import { CourseModuleForm } from "./course-module-form"
import type { CourseDetail, CourseModule, Lesson } from "./courses-api"
import {
  deleteLesson,
  deleteModule,
  updateLesson,
  updateModule,
} from "./courses-api"
import { LessonForm } from "./lesson-form"

type ModuleDialog = { open: boolean; module?: CourseModule }
type LessonDialog = { open: boolean; moduleId: string; lesson?: Lesson }

/**
 * The course authoring surface: ordered modules, each with ordered lessons.
 * Add/edit/reorder/remove is gated by `update Course`; the lesson body text is
 * editable and every structural change refreshes the course query.
 */
export function CourseCurriculum({ course }: { course: CourseDetail }) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const [moduleDialog, setModuleDialog] = useState<ModuleDialog>({
    open: false,
  })
  const [lessonDialog, setLessonDialog] = useState<LessonDialog | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "module" | "lesson"
    id: string
    title: string
  } | null>(null)

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["courses"] })

  const reorderModule = useMutation({
    mutationFn: (input: { module: CourseModule; position: number }) =>
      updateModule(input.module.id, {
        title: input.module.title,
        position: input.position,
      }),
    onSuccess: invalidate,
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to reorder")
      ),
  })

  const reorderLesson = useMutation({
    mutationFn: (input: { lesson: Lesson; position: number }) =>
      updateLesson(input.lesson.id, {
        title: input.lesson.title,
        content: input.lesson.content,
        isMandatory: input.lesson.isMandatory,
        requireSequential: input.lesson.requireSequential,
        position: input.position,
      }),
    onSuccess: invalidate,
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to reorder")
      ),
  })

  const modules = course.modules
  const hasEnrollments = (course.enrollmentCount ?? 0) > 0

  return (
    <div className="flex flex-col gap-4 px-4 lg:px-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-lg font-semibold">
            {t("Curriculum")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(
              "Modules run in order; lessons within a module run in order. Learners complete them sequentially."
            )}
          </p>
        </div>
        <Can I="update" a="Course">
          <Button
            size="sm"
            disabled={hasEnrollments}
            title={
              hasEnrollments
                ? t("Locked: this course has enrollments.")
                : undefined
            }
            onClick={() => setModuleDialog({ open: true })}
          >
            <PlusIcon data-icon="inline-start" />
            {t("Add Module")}
          </Button>
        </Can>
      </div>

      {hasEnrollments ? (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
          {t(
            "This course has enrollments, so its curriculum is locked. Lesson text and module names stay editable; archive the course to retire it."
          )}
        </p>
      ) : null}

      {modules.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {t("No modules yet. Add a module, then add lessons to it.")}
        </div>
      ) : (
        <ol className="flex flex-col gap-3">
          {modules.map((mod, moduleIndex) => (
            <li
              key={mod.id}
              className="flex flex-col gap-3 rounded-lg border p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
                    {mod.position}
                  </span>
                  <span className="font-medium">{mod.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {mod.lessons.length} {t("lessons")}
                  </span>
                </div>
                <Can I="update" a="Course">
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("Move module up")}
                      disabled={
                        moduleIndex === 0 ||
                        reorderModule.isPending ||
                        hasEnrollments
                      }
                      onClick={() =>
                        reorderModule.mutate({
                          module: mod,
                          position: mod.position - 1,
                        })
                      }
                    >
                      <ChevronUpIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("Move module down")}
                      disabled={
                        moduleIndex === modules.length - 1 ||
                        reorderModule.isPending ||
                        hasEnrollments
                      }
                      onClick={() =>
                        reorderModule.mutate({
                          module: mod,
                          position: mod.position + 1,
                        })
                      }
                    >
                      <ChevronDownIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("Edit module")}
                      onClick={() =>
                        setModuleDialog({ open: true, module: mod })
                      }
                    >
                      <SquarePenIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("Delete module")}
                      disabled={hasEnrollments}
                      onClick={() =>
                        setDeleteTarget({
                          kind: "module",
                          id: mod.id,
                          title: mod.title,
                        })
                      }
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                </Can>
              </div>

              {mod.lessons.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("No lessons in this module yet.")}
                </p>
              ) : (
                <ul className="flex flex-col divide-y rounded-md border">
                  {mod.lessons.map((lessonRow, lessonIndex) => (
                    <li
                      key={lessonRow.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <ListChecksIcon className="size-4 shrink-0 text-muted-foreground" />
                        <span className="truncate text-sm">
                          {lessonRow.title}
                        </span>
                        {lessonRow.isMandatory ? (
                          <Badge variant="outline" className="text-xs">
                            {t("Mandatory")}
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-xs text-muted-foreground"
                          >
                            {t("Optional")}
                          </Badge>
                        )}
                        {lessonRow.requireSequential ? (
                          <Badge variant="outline" className="text-xs">
                            {t("Sequential")}
                          </Badge>
                        ) : null}
                      </div>
                      <Can I="update" a="Course">
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("Move lesson up")}
                            disabled={
                              lessonIndex === 0 ||
                              reorderLesson.isPending ||
                              hasEnrollments
                            }
                            onClick={() =>
                              reorderLesson.mutate({
                                lesson: lessonRow,
                                position: lessonRow.position - 1,
                              })
                            }
                          >
                            <ChevronUpIcon />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("Move lesson down")}
                            disabled={
                              lessonIndex === mod.lessons.length - 1 ||
                              reorderLesson.isPending ||
                              hasEnrollments
                            }
                            onClick={() =>
                              reorderLesson.mutate({
                                lesson: lessonRow,
                                position: lessonRow.position + 1,
                              })
                            }
                          >
                            <ChevronDownIcon />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("Edit lesson")}
                            onClick={() =>
                              setLessonDialog({
                                open: true,
                                moduleId: mod.id,
                                lesson: lessonRow,
                              })
                            }
                          >
                            <SquarePenIcon />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("Delete lesson")}
                            disabled={hasEnrollments}
                            onClick={() =>
                              setDeleteTarget({
                                kind: "lesson",
                                id: lessonRow.id,
                                title: lessonRow.title,
                              })
                            }
                          >
                            <Trash2Icon />
                          </Button>
                        </div>
                      </Can>
                    </li>
                  ))}
                </ul>
              )}

              <Can I="update" a="Course">
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  disabled={hasEnrollments}
                  onClick={() =>
                    setLessonDialog({ open: true, moduleId: mod.id })
                  }
                >
                  <PlusIcon data-icon="inline-start" />
                  {t("Add Lesson")}
                </Button>
              </Can>
            </li>
          ))}
        </ol>
      )}

      <CourseModuleForm
        courseId={course.id}
        module={moduleDialog.module}
        open={moduleDialog.open}
        onOpenChange={(open) => setModuleDialog((prev) => ({ ...prev, open }))}
      />

      {lessonDialog ? (
        <LessonForm
          moduleId={lessonDialog.moduleId}
          courseId={course.id}
          lesson={lessonDialog.lesson}
          structureLocked={hasEnrollments}
          open={lessonDialog.open}
          onOpenChange={(open) => {
            if (!open) setLessonDialog(null)
          }}
        />
      ) : null}

      <ConfirmDeleteDialog
        open={deleteTarget != null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title={
          deleteTarget?.kind === "module"
            ? t("Delete Module")
            : t("Delete Lesson")
        }
        description={t(
          "This permanently removes the selected item. This cannot be undone."
        )}
        success={
          deleteTarget?.kind === "module"
            ? t("Module deleted")
            : t("Lesson deleted")
        }
        failure={t("Unable to delete")}
        onConfirm={async () => {
          if (!deleteTarget) return
          if (deleteTarget.kind === "module") {
            await deleteModule(deleteTarget.id)
          } else {
            await deleteLesson(deleteTarget.id)
          }
          await invalidate()
        }}
      />
    </div>
  )
}
