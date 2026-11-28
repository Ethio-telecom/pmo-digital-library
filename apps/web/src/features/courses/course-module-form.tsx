import { useForm } from "@tanstack/react-form"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import * as React from "react"
import { toast } from "sonner"
import * as z from "zod"
import { Button } from "@/components/ui/button"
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
import { useI18n } from "@/features/i18n/i18n-provider"
import { useDialogOpen } from "@/hooks/use-dialog-open"
import type { CourseModule } from "./courses-api"
import { addModule, updateModule } from "./courses-api"

const formSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Module title is required.")
    .max(120, "Module title must be at most 120 characters."),
})

export function CourseModuleForm({
  courseId,
  module: courseModule,
  open: openProp,
  onOpenChange,
}: {
  courseId: string
  module?: CourseModule
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const { t } = useI18n()
  const isEdit = courseModule != null
  const dialog = useDialogOpen(openProp, onOpenChange)
  const { open } = dialog
  const queryClient = useQueryClient()
  const formId = isEdit ? `module-form-${courseModule.id}` : "module-form"

  const save = useMutation({
    mutationFn: (title: string) =>
      isEdit
        ? updateModule(courseModule.id, {
            title,
            position: courseModule.position,
          })
        : addModule(courseId, { title }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["courses"] })
    },
  })

  const form = useForm({
    defaultValues: { title: courseModule?.title ?? "" },
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      try {
        await save.mutateAsync(value.title)
        toast.success(t(isEdit ? "Module updated" : "Module added"), {
          description: value.title,
        })
        dialog.setOpen(false)
        form.reset({ title: courseModule?.title ?? "" })
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : t("Unable to save module")
        )
      }
    },
  })

  React.useEffect(() => {
    if (open) form.reset({ title: courseModule?.title ?? "" })
  }, [form, open, courseModule?.title])

  return (
    <Dialog open={open} onOpenChange={dialog.setOpen}>
      <DialogContent className="flex flex-col gap-4 p-6 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(isEdit ? "Edit Module" : "Add Module")}</DialogTitle>
          <DialogDescription>
            {t(
              isEdit
                ? "Rename this module."
                : "Add a module to group lessons in a course."
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          noValidate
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
                      {t("Module title")}
                    </FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={isInvalid}
                      placeholder={t("Module 1 — Foundations")}
                      autoComplete="off"
                    />
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                )
              }}
            />
          </FieldGroup>
        </form>
        <DialogFooter>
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
                    : t("Add Module")}
              </Button>
            )}
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
