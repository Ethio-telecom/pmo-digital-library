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
import { departmentsQueryOptions } from "@/features/departments/departments-api"
import { useI18n } from "@/features/i18n/i18n-provider"
import { usersQueryOptions } from "@/features/users"
import { useDialogOpen } from "@/hooks/use-dialog-open"
import type { CreateEmployeeInput } from "./employees-api"
import { createEmployee } from "./employees-api"

const formSchema = z.object({
  employeeNumber: z
    .string()
    .trim()
    .min(1, "Employee number is required.")
    .max(40, "Employee number must be at most 40 characters."),
  userId: z.string().min(1, "User is required."),
  departmentId: z.string(),
})

const NONE = "__none__"
const blankValues = {
  employeeNumber: "",
  userId: "",
  departmentId: NONE,
}

export function EmployeesForm({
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
  const { data: users = [] } = useQuery({
    ...usersQueryOptions,
    enabled: open,
  })
  const { data: departments = [] } = useQuery({
    ...departmentsQueryOptions,
    enabled: open,
  })
  const userItems = users.map((user) => ({
    label: `${user.name} — ${user.email}`,
    value: user.id,
  }))
  const departmentItems = [
    { label: t("No department"), value: NONE },
    ...departments.map((department) => ({
      label: department.name,
      value: department.id,
    })),
  ]
  const formId = "employees-form"
  const saveEmployee = useMutation({
    mutationFn: (input: CreateEmployeeInput) => createEmployee(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] })
    },
  })
  const form = useForm({
    defaultValues: blankValues,
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      try {
        await saveEmployee.mutateAsync({
          employeeNumber: value.employeeNumber,
          userId: value.userId,
          departmentId: value.departmentId === NONE ? null : value.departmentId,
        })
        toast.success(t("Employee created"), {
          description: value.employeeNumber,
        })
        dialog.setOpen(false)
        form.reset(blankValues)
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("Unable to create employee")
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
        <Can I="create" a="Employee">
          <DialogTrigger render={<Button size="sm" />}>
            <PlusIcon data-icon="inline-start" />
            {t("Add Employee")}
          </DialogTrigger>
        </Can>
      )}
      <DialogContent className="flex max-h-[min(40rem,calc(100vh-2rem))] flex-col overflow-hidden p-6 sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t("Add Employee")}</DialogTitle>
          <DialogDescription>
            {t("Link a user account to an employee number.")}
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
            <form.Field
              name="departmentId"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("Department")}
                    </FieldLabel>
                    <Select
                      items={departmentItems}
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
                        <SelectValue placeholder={t("Select a department")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {departmentItems.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldDescription>
                      {t("Optional. Used for manager oversight.")}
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
                  {isSubmitting ? t("Adding...") : t("Add Employee")}
                </Button>
              )}
            />
          </Field>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
