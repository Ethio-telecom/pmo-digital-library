import { useForm } from "@tanstack/react-form"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { z } from "zod"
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useI18n } from "@/features/i18n/i18n-provider"
import { useDialogOpen } from "@/hooks/use-dialog-open"
import {
  type AssignmentSummary,
  createAssignment,
  updateAssignment,
} from "./assignments-api"

const formSchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(120),
  instructions: z.string().max(20_000),
  deadlineAt: z.string().min(1, "Deadline is required."),
  maxMarks: z.number().int().min(1).max(1000),
  allowLate: z.boolean(),
  requiredForCompletion: z.boolean(),
})

type FormValues = z.output<typeof formSchema>

function toLocalInputValue(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function valuesFrom(assignment?: AssignmentSummary): FormValues {
  if (!assignment) {
    const inOneWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    return {
      title: "",
      instructions: "",
      deadlineAt: toLocalInputValue(inOneWeek.toISOString()),
      maxMarks: 100,
      allowLate: false,
      requiredForCompletion: false,
    }
  }
  return {
    title: assignment.title,
    instructions: assignment.instructions,
    deadlineAt: toLocalInputValue(assignment.deadlineAt),
    maxMarks: assignment.maxMarks,
    allowLate: assignment.allowLate,
    requiredForCompletion: assignment.requiredForCompletion,
  }
}

function toInput(value: FormValues) {
  return {
    title: value.title,
    instructions: value.instructions,
    deadlineAt: new Date(value.deadlineAt),
    maxMarks: value.maxMarks,
    allowLate: value.allowLate,
    acceptMimeTypes: null as string[] | null,
    requiredForCompletion: value.requiredForCompletion,
  }
}

export function AssignmentForm({
  courseId,
  assignment,
  open: openProp,
  onOpenChange,
}: {
  courseId: string
  assignment?: AssignmentSummary
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const { t } = useI18n()
  const dialog = useDialogOpen(openProp, onOpenChange)
  const queryClient = useQueryClient()
  const editing = assignment != null

  const form = useForm({
    defaultValues: valuesFrom(assignment),
    validators: {
      onSubmit: formSchema,
    },
    onSubmit: async ({ value }) => {
      const input = toInput(value)
      try {
        if (editing) {
          await updateAssignment(assignment.id, input)
          toast.success(t("Assignment updated"))
        } else {
          await createAssignment(courseId, input)
          toast.success(t("Assignment created"))
        }
        await queryClient.invalidateQueries({ queryKey: ["assignments"] })
        dialog.setOpen(false)
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : editing
              ? t("Unable to update assignment")
              : t("Unable to create assignment")
        )
      }
    },
  })

  const save = useMutation({
    mutationFn: () => form.handleSubmit(),
  })

  return (
    <Dialog
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open) form.reset(valuesFrom(assignment))
        dialog.setOpen(open)
      }}
    >
      <DialogContent className="flex max-h-[90vh] w-full max-w-lg flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>
            {editing ? t("Edit assignment") : t("Add assignment")}
          </DialogTitle>
          <DialogDescription>
            {t(
              "Set instructions, deadline, marks, and whether it is required to complete the course."
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            void save.mutateAsync()
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <FieldGroup>
              <form.Field name="title">
                {(field) => (
                  <Field data-invalid={field.state.meta.errors.length > 0}>
                    <FieldLabel>{t("Title")}</FieldLabel>
                    <Input
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                    />
                    <FieldError errors={field.state.meta.errors} />
                  </Field>
                )}
              </form.Field>
              <form.Field name="instructions">
                {(field) => (
                  <Field>
                    <FieldLabel>{t("Instructions")}</FieldLabel>
                    <Textarea
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      rows={5}
                    />
                  </Field>
                )}
              </form.Field>
              <form.Field name="deadlineAt">
                {(field) => (
                  <Field data-invalid={field.state.meta.errors.length > 0}>
                    <FieldLabel>{t("Deadline")}</FieldLabel>
                    <Input
                      type="datetime-local"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                    />
                    <FieldError errors={field.state.meta.errors} />
                  </Field>
                )}
              </form.Field>
              <form.Field name="maxMarks">
                {(field) => (
                  <Field>
                    <FieldLabel>{t("Max marks")}</FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      max={1000}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(Number(event.target.value))
                      }
                    />
                  </Field>
                )}
              </form.Field>
              <form.Field name="allowLate">
                {(field) => (
                  <Field orientation="horizontal">
                    <Checkbox
                      checked={field.state.value}
                      onCheckedChange={(checked) =>
                        field.handleChange(checked === true)
                      }
                    />
                    <FieldLabel>{t("Allow late submissions")}</FieldLabel>
                  </Field>
                )}
              </form.Field>
              <form.Field name="requiredForCompletion">
                {(field) => (
                  <Field orientation="horizontal">
                    <Checkbox
                      checked={field.state.value}
                      onCheckedChange={(checked) =>
                        field.handleChange(checked === true)
                      }
                    />
                    <FieldLabel>{t("Required for course completion")}</FieldLabel>
                  </Field>
                )}
              </form.Field>
            </FieldGroup>
          </div>
          <DialogFooter className="shrink-0 border-t px-6 py-4">
            <DialogClose render={<Button variant="outline" type="button" />}>
              {t("Cancel")}
            </DialogClose>
            <Button type="submit" disabled={save.isPending}>
              {editing ? t("Save") : t("Create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
