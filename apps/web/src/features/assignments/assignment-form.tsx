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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useI18n } from "@/features/i18n/i18n-provider"
import { useDialogOpen } from "@/hooks/use-dialog-open"
import {
  type AssignmentSummary,
  createAssignment,
  updateAssignment,
} from "./assignments-api"

const MEDIA_MAX_MB = 100

const formSchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(120),
  instructions: z.string().max(20_000),
  deadlineAt: z.string().min(1, "Deadline is required."),
  maxMarks: z.number().int().min(1).max(1000),
  allowLate: z.boolean(),
  acceptPreset: z.enum(["org_default", "pdf_only"]),
  maxFileMb: z.string(),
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
      acceptPreset: "org_default",
      maxFileMb: "",
      requiredForCompletion: false,
    }
  }
  const onlyPdf =
    assignment.acceptMimeTypes?.length === 1 &&
    assignment.acceptMimeTypes[0] === "application/pdf"
  return {
    title: assignment.title,
    instructions: assignment.instructions,
    deadlineAt: toLocalInputValue(assignment.deadlineAt),
    maxMarks: assignment.maxMarks,
    allowLate: assignment.allowLate,
    acceptPreset: onlyPdf ? "pdf_only" : "org_default",
    maxFileMb:
      assignment.maxFileBytes != null
        ? String(Math.round(assignment.maxFileBytes / (1024 * 1024)))
        : "",
    requiredForCompletion: assignment.requiredForCompletion,
  }
}

function toInput(value: FormValues) {
  const trimmedMb = value.maxFileMb.trim()
  const maxFileBytes =
    trimmedMb === ""
      ? null
      : Math.min(
          MEDIA_MAX_MB * 1024 * 1024,
          Math.max(1, Number(trimmedMb)) * 1024 * 1024
        )
  return {
    title: value.title,
    instructions: value.instructions,
    deadlineAt: new Date(value.deadlineAt),
    maxMarks: value.maxMarks,
    allowLate: value.allowLate,
    acceptMimeTypes:
      value.acceptPreset === "pdf_only"
        ? (["application/pdf"] as string[])
        : null,
    maxFileBytes,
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
              "Set instructions, deadline, marks, file limits, and whether it is required to complete the course."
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
                    <FieldLabel htmlFor="assignment-title">
                      {t("Title")}
                    </FieldLabel>
                    <Input
                      id="assignment-title"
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
                    <FieldLabel htmlFor="assignment-instructions">
                      {t("Instructions")}
                    </FieldLabel>
                    <Textarea
                      id="assignment-instructions"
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
                    <FieldLabel htmlFor="assignment-deadline">
                      {t("Deadline")}
                    </FieldLabel>
                    <Input
                      id="assignment-deadline"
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
                    <FieldLabel htmlFor="assignment-max-marks">
                      {t("Max marks")}
                    </FieldLabel>
                    <Input
                      id="assignment-max-marks"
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
              <form.Field name="acceptPreset">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="assignment-accept-files">
                      {t("Accepted files")}
                    </FieldLabel>
                    <Select
                      value={field.state.value}
                      onValueChange={(value) =>
                        field.handleChange(
                          value === "pdf_only" ? "pdf_only" : "org_default"
                        )
                      }
                    >
                      <SelectTrigger id="assignment-accept-files">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="org_default">
                            {t("Organization media allowlist")}
                          </SelectItem>
                          <SelectItem value="pdf_only">
                            {t("PDF only")}
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </form.Field>
              <form.Field name="maxFileMb">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="assignment-max-file">
                      {t("Max file size (MB)")}
                    </FieldLabel>
                    <Input
                      id="assignment-max-file"
                      type="number"
                      min={1}
                      max={MEDIA_MAX_MB}
                      placeholder={String(MEDIA_MAX_MB)}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      {t("Leave blank to use the organization media limit.")}
                    </p>
                  </Field>
                )}
              </form.Field>
              <form.Field name="allowLate">
                {(field) => (
                  <Field orientation="horizontal">
                    <Checkbox
                      id="assignment-allow-late"
                      checked={field.state.value}
                      onCheckedChange={(checked) =>
                        field.handleChange(checked === true)
                      }
                    />
                    <FieldLabel htmlFor="assignment-allow-late">
                      {t("Allow late submissions")}
                    </FieldLabel>
                  </Field>
                )}
              </form.Field>
              <form.Field name="requiredForCompletion">
                {(field) => (
                  <Field orientation="horizontal">
                    <Checkbox
                      id="assignment-required"
                      checked={field.state.value}
                      onCheckedChange={(checked) =>
                        field.handleChange(checked === true)
                      }
                    />
                    <FieldLabel htmlFor="assignment-required">
                      {t("Required for course completion")}
                    </FieldLabel>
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
