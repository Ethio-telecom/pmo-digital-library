import { useForm } from "@tanstack/react-form"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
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
  DialogTrigger,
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
import { useDialogOpen } from "@/hooks/use-dialog-open"
import type {
  Course,
  CreateCourseInput,
  EnrollmentMode,
  UpdateCourseInput,
} from "./courses-api"
import {
  createCourse,
  ENROLLMENT_MODE_LABELS,
  ENROLLMENT_MODES,
  updateCourse,
} from "./courses-api"

const formSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Course code is required.")
    .max(40, "Course code must be at most 40 characters."),
  title: z
    .string()
    .trim()
    .min(1, "Title is required.")
    .max(120, "Title must be at most 120 characters."),
  description: z.string().max(2000, "Description is too long."),
  capacity: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || (/^\d+$/.test(value) && Number(value) >= 1),
      "Capacity must be a positive whole number, or blank for unlimited."
    ),
  enrollmentMode: z.enum(ENROLLMENT_MODES),
})

const enrollmentModeItems = ENROLLMENT_MODES.map((value) => ({
  value,
  label: ENROLLMENT_MODE_LABELS[value],
}))

function courseFormValues(course?: Course) {
  return {
    code: course?.code ?? "",
    title: course?.title ?? "",
    description: course?.description ?? "",
    capacity: course?.capacity != null ? String(course.capacity) : "",
    enrollmentMode: (course?.enrollmentMode ?? "invite_only") as EnrollmentMode,
  }
}

export function CoursesForm({
  course,
  open: openProp,
  onOpenChange,
  showTrigger,
}: {
  course?: Course
  open?: boolean
  onOpenChange?: (open: boolean) => void
  showTrigger?: boolean
}) {
  const { t } = useI18n()
  const isEdit = course != null
  const dialog = useDialogOpen(openProp, onOpenChange)
  const { open } = dialog
  const queryClient = useQueryClient()
  const formId = isEdit ? `courses-form-${course.id}` : "courses-form"

  const saveCourse = useMutation({
    mutationFn: (value: {
      code: string
      title: string
      description: string
      capacity: string
      enrollmentMode: EnrollmentMode
    }) => {
      const capacity = value.capacity === "" ? null : Number(value.capacity)
      if (isEdit) {
        return updateCourse(course.id, {
          title: value.title,
          description: value.description || null,
          capacity,
          enrollmentMode: value.enrollmentMode,
        } satisfies UpdateCourseInput)
      }
      return createCourse({
        code: value.code,
        title: value.title,
        description: value.description || null,
        capacity,
        enrollmentMode: value.enrollmentMode,
      } satisfies CreateCourseInput)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["courses"] })
    },
  })

  const form = useForm({
    defaultValues: courseFormValues(course),
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      try {
        await saveCourse.mutateAsync(value)
        toast.success(t(isEdit ? "Course updated" : "Course created"), {
          description: value.title,
        })
        dialog.setOpen(false)
        form.reset(courseFormValues(course))
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : isEdit
              ? t("Unable to update course")
              : t("Unable to create course")
        )
      }
    },
  })

  React.useEffect(() => {
    if (open) form.reset(courseFormValues(course))
  }, [form, open, course])

  function handleOpenChange(nextOpen: boolean) {
    dialog.setOpen(nextOpen)
    if (!nextOpen) form.reset(courseFormValues(course))
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {isEdit || showTrigger === false ? null : (
        <Can I="create" a="Course">
          <DialogTrigger render={<Button size="sm" />}>
            <PlusIcon data-icon="inline-start" />
            {t("Add Course")}
          </DialogTrigger>
        </Can>
      )}
      <DialogContent className="flex max-h-[min(40rem,calc(100vh-2rem))] flex-col overflow-hidden p-6 sm:max-w-xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t(isEdit ? "Edit Course" : "Add Course")}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? t("Update this course's title, description, and capacity.")
              : t(
                  "Create an online course. You can add modules and lessons next."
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
            {isEdit ? null : (
              <form.Field
                name="code"
                children={(field) => {
                  const isInvalid =
                    field.state.meta.isTouched && !field.state.meta.isValid
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor={field.name}>
                        {t("Course code")}
                      </FieldLabel>
                      <Input
                        id={field.name}
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        aria-invalid={isInvalid}
                        placeholder="CRS-101"
                        autoComplete="off"
                      />
                      <FieldDescription>
                        {t("A unique code that identifies this course.")}
                      </FieldDescription>
                      {isInvalid && (
                        <FieldError errors={field.state.meta.errors} />
                      )}
                    </Field>
                  )
                }}
              />
            )}
            <form.Field
              name="title"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>{t("Title")}</FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={isInvalid}
                      placeholder={t("Workplace Safety")}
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
              name="description"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("Description")}
                    </FieldLabel>
                    <InputGroup>
                      <InputGroupTextarea
                        id={field.name}
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder={t("What this course covers")}
                        rows={5}
                        className="min-h-20 resize-none"
                        aria-invalid={isInvalid}
                      />
                      <InputGroupAddon align="block-end">
                        <InputGroupText className="tabular-nums">
                          {field.state.value.length}/2000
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
              name="capacity"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("Capacity")}
                    </FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      inputMode="numeric"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={isInvalid}
                      placeholder={t("Unlimited")}
                      autoComplete="off"
                    />
                    <FieldDescription>
                      {t("Leave blank for unlimited enrollment.")}
                    </FieldDescription>
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                )
              }}
            />
            <form.Field
              name="enrollmentMode"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("Enrollment mode")}
                    </FieldLabel>
                    <Select
                      items={enrollmentModeItems}
                      value={field.state.value}
                      onValueChange={(value) => {
                        if (value != null)
                          field.handleChange(value as EnrollmentMode)
                      }}
                    >
                      <SelectTrigger
                        id={field.name}
                        className="w-full min-w-0"
                        aria-invalid={isInvalid}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {enrollmentModeItems.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {t(item.label)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldDescription>
                      {t(
                        "Open lets learners self-enroll. Approval requires a manager. Invite only is admin enroll."
                      )}
                    </FieldDescription>
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                )
              }}
            />
          </FieldGroup>
        </form>
        <DialogFooter className="-mx-6 -mb-6 shrink-0">
          <Field orientation="horizontal" className="justify-end">
            <DialogClose render={<Button variant="outline" />}>
              {t("Cancel")}
            </DialogClose>
            <form.Subscribe
              selector={(state) => state.isSubmitting}
              children={(isSubmitting) => (
                <Button type="submit" form={formId} disabled={isSubmitting}>
                  {isSubmitting
                    ? isEdit
                      ? t("Saving...")
                      : t("Adding...")
                    : isEdit
                      ? t("Save Changes")
                      : t("Add Course")}
                </Button>
              )}
            />
          </Field>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
