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
import { employeesQueryOptions } from "@/features/employees/employees-api"
import { useI18n } from "@/features/i18n/i18n-provider"
import { useDialogOpen } from "@/hooks/use-dialog-open"
import {
  createSection,
  type Section,
  updateSection,
} from "./sections-api"

const formSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Section name is required.")
    .max(120, "Section name must be at most 120 characters."),
  managerId: z.string(),
})

const NONE = "__none__"
const blankValues = { name: "", managerId: NONE }

export function SectionsForm({
  section,
  departmentId,
  open: openProp,
  onOpenChange,
  showTrigger,
}: {
  section?: Section
  /** Required when creating; ignored when editing an existing section. */
  departmentId?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  showTrigger?: boolean
}) {
  const { t } = useI18n()
  const dialog = useDialogOpen(openProp, onOpenChange)
  const { open } = dialog
  const queryClient = useQueryClient()
  const editing = Boolean(section)
  const parentDepartmentId = section?.departmentId ?? departmentId
  const { data: employees = [] } = useQuery({
    ...employeesQueryOptions,
    enabled: open,
  })
  const employeeItems = [
    { label: t("No manager"), value: NONE },
    ...employees.map((employee) => ({
      label: `${employee.name} — ${employee.employeeNumber}`,
      value: employee.id,
    })),
  ]
  const formId = "sections-form"
  const saveSection = useMutation({
    mutationFn: async (value: z.output<typeof formSchema>) => {
      const payload = {
        name: value.name,
        managerId: value.managerId === NONE ? null : value.managerId,
      }
      if (section) {
        return updateSection(section.id, payload)
      }
      if (!parentDepartmentId) {
        throw new Error(t("Department is required"))
      }
      return createSection({
        departmentId: parentDepartmentId,
        ...payload,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sections"] })
    },
  })
  const form = useForm({
    defaultValues: blankValues,
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      try {
        await saveSection.mutateAsync(value)
        toast.success(
          editing ? t("Section updated") : t("Section created"),
          { description: value.name }
        )
        dialog.setOpen(false)
        form.reset(blankValues)
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("Unable to save section")
        )
      }
    },
  })

  React.useEffect(() => {
    if (!open) return
    form.reset(
      section
        ? {
            name: section.name,
            managerId: section.managerId ?? NONE,
          }
        : blankValues
    )
  }, [form, open, section])

  function handleOpenChange(nextOpen: boolean) {
    dialog.setOpen(nextOpen)
    if (!nextOpen) form.reset(blankValues)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {showTrigger === false ? null : (
        <Can I="create" a="Section">
          <DialogTrigger render={<Button size="sm" />}>
            <PlusIcon data-icon="inline-start" />
            {t("Add Section")}
          </DialogTrigger>
        </Can>
      )}
      <DialogContent className="flex max-h-[min(40rem,calc(100vh-2rem))] flex-col overflow-hidden p-6 sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>
            {editing ? t("Edit Section") : t("Add Section")}
          </DialogTitle>
          <DialogDescription>
            {t("Group employees within a department and assign a section manager.")}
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
              name="name"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>{t("Name")}</FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={isInvalid}
                      placeholder="Platform"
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
              name="managerId"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>{t("Manager")}</FieldLabel>
                    <Select
                      items={employeeItems}
                      value={field.state.value}
                      onValueChange={(value) => {
                        if (value != null) field.handleChange(value)
                      }}
                    >
                      <SelectTrigger
                        id={field.name}
                        className="w-full min-w-0"
                        aria-invalid={isInvalid}
                      >
                        <SelectValue placeholder={t("Select a manager")} />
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
                      {t("The manager can list employees in this section.")}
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
                    ? t("Saving...")
                    : editing
                      ? t("Save changes")
                      : t("Add Section")}
                </Button>
              )}
            />
          </Field>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
