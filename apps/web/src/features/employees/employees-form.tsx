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
import { useI18n } from "@/features/i18n/i18n-provider"
import { sectionsQueryOptions } from "@/features/sections/sections-api"
import { usersQueryOptions } from "@/features/users"
import { useDialogOpen } from "@/hooks/use-dialog-open"
import type { Employee } from "./employees-api"
import { createEmployee, updateEmployee } from "./employees-api"

const createSchema = z.object({
  employeeNumber: z
    .string()
    .trim()
    .min(1, "Employee number is required.")
    .max(40, "Employee number must be at most 40 characters."),
  userId: z.string().min(1, "User is required."),
  sectionId: z.string(),
})

const editSchema = z.object({
  employeeNumber: z
    .string()
    .trim()
    .min(1, "Employee number is required.")
    .max(40, "Employee number must be at most 40 characters."),
  userId: z.string(),
  sectionId: z.string(),
})

const NONE = "__none__"
const blankValues = {
  employeeNumber: "",
  userId: "",
  sectionId: NONE,
}

export function EmployeesForm({
  employee,
  open: openProp,
  onOpenChange,
  showTrigger,
}: {
  employee?: Employee
  open?: boolean
  onOpenChange?: (open: boolean) => void
  showTrigger?: boolean
}) {
  const { t } = useI18n()
  const dialog = useDialogOpen(openProp, onOpenChange)
  const { open } = dialog
  const queryClient = useQueryClient()
  const editing = Boolean(employee)
  const { data: users = [] } = useQuery({
    ...usersQueryOptions,
    enabled: open && !editing,
  })
  const { data: sections = [] } = useQuery({
    ...sectionsQueryOptions(),
    enabled: open,
  })
  const userItems = users.map((user) => ({
    label: `${user.name} — ${user.email}`,
    value: user.id,
  }))
  const sectionItems = [
    { label: t("No section"), value: NONE },
    ...sections.map((section) => ({
      label: section.departmentName
        ? `${section.departmentName} / ${section.name}`
        : section.name,
      value: section.id,
    })),
  ]
  const formId = "employees-form"
  const saveEmployee = useMutation({
    mutationFn: async (value: z.output<typeof createSchema>) => {
      const sectionId = value.sectionId === NONE ? null : value.sectionId
      if (employee) {
        return updateEmployee(employee.id, {
          employeeNumber: value.employeeNumber,
          sectionId,
        })
      }
      return createEmployee({
        employeeNumber: value.employeeNumber,
        userId: value.userId,
        sectionId,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] })
    },
  })
  const form = useForm({
    defaultValues: blankValues,
    validators: { onSubmit: editing ? editSchema : createSchema },
    onSubmit: async ({ value }) => {
      try {
        await saveEmployee.mutateAsync(value)
        toast.success(
          editing ? t("Employee updated") : t("Employee created"),
          { description: value.employeeNumber }
        )
        dialog.setOpen(false)
        form.reset(blankValues)
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("Unable to save employee")
        )
      }
    },
  })

  React.useEffect(() => {
    if (!open) return
    form.reset(
      employee
        ? {
            employeeNumber: employee.employeeNumber,
            userId: employee.id,
            sectionId: employee.sectionId ?? NONE,
          }
        : blankValues
    )
  }, [form, open, employee])

  function handleOpenChange(nextOpen: boolean) {
    dialog.setOpen(nextOpen)
    if (!nextOpen) form.reset(blankValues)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {showTrigger === false ? null : (
        <Can I="create" a="Employee">
          <DialogTrigger render={<Button size="sm" />}>
            <PlusIcon data-icon="inline-start" />
            {t("Add Employee")}
          </DialogTrigger>
        </Can>
      )}
      <DialogContent className="flex max-h-[min(40rem,calc(100vh-2rem))] flex-col overflow-hidden p-6 sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>
            {editing ? t("Edit Employee") : t("Add Employee")}
          </DialogTitle>
          <DialogDescription>
            {editing
              ? t("Update the employee number or section assignment.")
              : t("Link a user account to an employee number.")}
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
              name="employeeNumber"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("Employee number")}
                    </FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={isInvalid}
                      placeholder="EMP-001"
                      autoComplete="off"
                    />
                    <FieldDescription>
                      {t("Must be unique across the organization.")}
                    </FieldDescription>
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                )
              }}
            />
            {editing ? (
              <Field>
                <FieldLabel>{t("User account")}</FieldLabel>
                <Input
                  value={`${employee?.name ?? ""} — ${employee?.email ?? ""}`}
                  disabled
                  readOnly
                />
                <FieldDescription>
                  {t("The linked account cannot be changed here.")}
                </FieldDescription>
              </Field>
            ) : (
              <form.Field
                name="userId"
                children={(field) => {
                  const isInvalid =
                    field.state.meta.isTouched && !field.state.meta.isValid
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor={field.name}>
                        {t("User account")}
                      </FieldLabel>
                      <Select
                        items={userItems}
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
                          <SelectValue placeholder={t("Select a user")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {userItems.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <FieldDescription>
                        {t("The employee signs in with this account.")}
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
              name="sectionId"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("Section")}
                    </FieldLabel>
                    <Select
                      items={sectionItems}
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
                        <SelectValue placeholder={t("Select a section")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {sectionItems.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldDescription>
                      {t("Optional. Department is inferred from the section.")}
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
                      : t("Add Employee")}
                </Button>
              )}
            />
          </Field>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
