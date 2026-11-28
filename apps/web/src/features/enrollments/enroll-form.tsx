import { useForm } from "@tanstack/react-form"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Can } from "@/features/authz"
import { coursePageQueryOptions } from "@/features/courses"
import { employeesQueryOptions } from "@/features/employees"
import { useI18n } from "@/features/i18n/i18n-provider"
import { useDialogOpen } from "@/hooks/use-dialog-open"
import { createEnrollment } from "./enrollments-api"

const formSchema = z.object({
  courseId: z.string().min(1, "Course is required."),
  employeeId: z.string().min(1, "Employee is required."),
})

const blankValues = { courseId: "", employeeId: "" }

export function EnrollForm({
  open: openProp,
  onOpenChange,
  showTrigger,
}: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  showTrigger?: boolean
}) {
  const { t } = useI18n()
  const dialog = useDialogOpen(openProp, onOpenChange)
  const { open } = dialog
  const queryClient = useQueryClient()
  const { data: coursePage } = useQuery({
    ...coursePageQueryOptions({ page: 1, perPage: 100 }),
    enabled: open,
  })
  const { data: employees = [] } = useQuery({
    ...employeesQueryOptions,
    enabled: open,
  })
  const publishedCourses = (coursePage?.items ?? []).filter(
    (course) => course.status === "published"
  )
  const courseItems = publishedCourses.map((course) => ({
    label: `${course.title} (${course.code})`,
    value: course.id,
  }))
  const employeeItems = employees.map((employee) => ({
    label: `${employee.name} — ${employee.employeeNumber}`,
    value: employee.id,
  }))
  const formId = "enroll-form"
  const enroll = useMutation({
    mutationFn: (input: { courseId: string; employeeId: string }) =>
      createEnrollment(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
        queryClient.invalidateQueries({ queryKey: ["learning"] }),
      ])
    },
  })
  const form = useForm({
    defaultValues: blankValues,
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      try {
        await enroll.mutateAsync(value)
        toast.success(t("Employee enrolled"))
        dialog.setOpen(false)
        form.reset(blankValues)
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("Unable to enroll employee")
        )
      }
    },
  })

  React.useEffect(() => {
    if (open) form.reset(blankValues)
  }, [form, open])

  function handleOpenChange(nextOpen: boolean) {
    dialog.setOpen(nextOpen)
    if (!nextOpen) form.reset(blankValues)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {showTrigger === false ? null : (
        <Can I="create" a="Enrollment">
          <DialogTrigger render={<Button size="sm" />}>
            <PlusIcon data-icon="inline-start" />
            {t("Enroll Employee")}
          </DialogTrigger>
        </Can>
      )}
      <DialogContent className="flex max-h-[min(40rem,calc(100vh-2rem))] flex-col overflow-hidden p-6 sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t("Enroll Employee")}</DialogTitle>
          <DialogDescription>
            {t("Enroll an employee into a published course.")}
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
              name="courseId"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>{t("Course")}</FieldLabel>
                    <Select
                      items={courseItems}
                      value={field.state.value || null}
                      onValueChange={(value) => {
                        if (value != null) field.handleChange(value)
                      }}
                    >
                      <SelectTrigger
                        id={field.name}
                        className="w-full min-w-0"
                        aria-invalid={isInvalid}
                      >
                        <SelectValue
                          placeholder={t("Select a published course")}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {courseItems.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldDescription>
                      {publishedCourses.length === 0
                        ? t(
                            "No published courses are available to enroll into."
                          )
                        : t("Only published courses can be enrolled into.")}
                    </FieldDescription>
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                )
              }}
            />
            <form.Field
              name="employeeId"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("Employee")}
                    </FieldLabel>
                    <Select
                      items={employeeItems}
                      value={field.state.value || null}
                      onValueChange={(value) => {
                        if (value != null) field.handleChange(value)
                      }}
                    >
                      <SelectTrigger
                        id={field.name}
                        className="w-full min-w-0"
                        aria-invalid={isInvalid}
                      >
                        <SelectValue placeholder={t("Select an employee")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {employeeItems.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldDescription>
                      {t(
                        "Enrolling twice into the same active course is blocked."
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
                  {isSubmitting ? t("Enrolling...") : t("Enroll Employee")}
                </Button>
              )}
            />
          </Field>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
