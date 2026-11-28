import { useForm } from "@tanstack/react-form"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import * as React from "react"
import { toast } from "sonner"
import * as z from "zod"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { useI18n } from "@/features/i18n/i18n-provider"
import { useDialogOpen } from "@/hooks/use-dialog-open"
import type { Lesson } from "./courses-api"
import { addLesson, updateLesson } from "./courses-api"
import { LessonMaterials } from "./lesson-materials"

const formSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Lesson title is required.")
    .max(120, "Lesson title must be at most 120 characters."),
  content: z.string().max(20000, "Lesson content is too long."),
  isMandatory: z.boolean(),
  requireSequential: z.boolean(),
})

function lessonValues(lesson?: Lesson) {
  return {
    title: lesson?.title ?? "",
    content: lesson?.content ?? "",
    isMandatory: lesson?.isMandatory ?? true,
    requireSequential: lesson?.requireSequential ?? true,
  }
}

export function LessonForm({
  moduleId,
  courseId,
  lesson,
  structureLocked = false,
  open: openProp,
  onOpenChange,
}: {
  moduleId: string
  courseId: string
  lesson?: Lesson
  structureLocked?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const { t } = useI18n()
  const isEdit = lesson != null
  const dialog = useDialogOpen(openProp, onOpenChange)
  const { open } = dialog
  const queryClient = useQueryClient()
  const formId = isEdit ? `lesson-form-${lesson.id}` : "lesson-form"

  const save = useMutation({
    mutationFn: (value: ReturnType<typeof lessonValues>) =>
      isEdit
        ? updateLesson(lesson.id, { ...value, position: lesson.position })
        : addLesson(moduleId, value),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["courses"] })
    },
  })

  const form = useForm({
    defaultValues: lessonValues(lesson),
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      try {
        await save.mutateAsync(value)
        toast.success(t(isEdit ? "Lesson updated" : "Lesson added"), {
          description: value.title,
        })
        dialog.setOpen(false)
        form.reset(lessonValues(lesson))
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : t("Unable to save lesson")
        )
      }
    },
  })

  React.useEffect(() => {
    if (open) form.reset(lessonValues(lesson))
  }, [form, open, lesson])

  return (
    <Dialog open={open} onOpenChange={dialog.setOpen}>
      <DialogContent className="flex max-h-[min(44rem,calc(100vh-2rem))] flex-col overflow-hidden p-6 sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t(isEdit ? "Edit Lesson" : "Add Lesson")}</DialogTitle>
          <DialogDescription>
            {structureLocked
              ? t(
                  "This course has enrollments. You can edit the lesson text, but mandatory and sequential settings are locked."
                )
              : t(
                  "Lessons hold text content. Mark which ones are required to complete the course."
                )}
          </DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          noValidate
          className="-mx-3 min-h-0 min-w-0 overflow-x-hidden overflow-y-auto px-3"
          onSubmit={(e) => {
            e.preventDefault()
            form.handleSubmit()
          }}
        >
          <FieldGroup>
            <form.Field
              name="title"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("Lesson title")}
                    </FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={isInvalid}
                      placeholder={t("Safety overview")}
                      autoComplete="off"
                    />
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                )
              }}
            />
            <form.Field
              name="content"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>{t("Content")}</FieldLabel>
                    <InputGroup>
                      <InputGroupTextarea
                        id={field.name}
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder={t("Write the lesson body here")}
                        rows={10}
                        className="min-h-40 resize-none"
                        aria-invalid={isInvalid}
                      />
                      <InputGroupAddon align="block-end">
                        <InputGroupText className="tabular-nums">
                          {field.state.value.length}/20000
                        </InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                )
              }}
            />
            <form.Field
              name="isMandatory"
              children={(field) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id={field.name}
                    checked={field.state.value}
                    disabled={structureLocked}
                    onCheckedChange={(checked) => field.handleChange(!!checked)}
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <FieldLabel htmlFor={field.name}>
                      {t("Mandatory lesson")}
                    </FieldLabel>
                    <FieldDescription>
                      {t(
                        "Learners must complete this lesson to finish the course."
                      )}
                    </FieldDescription>
                  </div>
                </Field>
              )}
            />
            <form.Field
              name="requireSequential"
              children={(field) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id={field.name}
                    checked={field.state.value}
                    disabled={structureLocked}
                    onCheckedChange={(checked) => field.handleChange(!!checked)}
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <FieldLabel htmlFor={field.name}>
                      {t("Require earlier lessons first")}
                    </FieldLabel>
                    <FieldDescription>
                      {t(
                        "Learners must complete every earlier lesson before this one."
                      )}
                    </FieldDescription>
                  </div>
                </Field>
              )}
            />
          </FieldGroup>
        </form>
        {lesson ? (
          <div className="shrink-0 pt-2">
            <LessonMaterials
              lesson={lesson}
              courseId={courseId}
              structureLocked={structureLocked}
            />
          </div>
        ) : null}
        <DialogFooter className="-mx-6 -mb-6 shrink-0">
          <DialogClose render={<Button variant="outline" />}>
            {t("Cancel")}
          </DialogClose>
          <form.Subscribe
            selector={(state) => state.isSubmitting}
            children={(isSubmitting) => (
              <Button type="submit" form={formId} disabled={isSubmitting}>
                {isSubmitting
                  ? t("Saving...")
                  : isEdit
                    ? t("Save Changes")
                    : t("Add Lesson")}
              </Button>
            )}
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
