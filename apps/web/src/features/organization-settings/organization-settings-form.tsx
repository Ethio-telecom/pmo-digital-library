import { useForm } from "@tanstack/react-form"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import * as React from "react"
import { toast } from "sonner"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Can } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import {
  type OrganizationSettings,
  organizationSettingsInputSchema,
  organizationSettingsQueryOptions,
  updateOrganizationSettings,
} from "./organization-settings-api"

/** Form always submits a number; API PATCH keeps the field optional. */
const organizationSettingsFormSchema = organizationSettingsInputSchema.extend({
  assignmentReminderHoursBefore: z
    .number()
    .int()
    .min(1, "Reminder lead time must be at least 1 hour.")
    .max(168, "Reminder lead time must be at most 168 hours."),
})

function settingsValues(settings: OrganizationSettings) {
  return {
    assignmentReminderHoursBefore: settings.assignmentReminderHoursBefore,
  }
}

export function OrganizationSettingsForm() {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const { data: settings, isLoading } = useQuery(
    organizationSettingsQueryOptions
  )

  const save = useMutation({
    mutationFn: updateOrganizationSettings,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: organizationSettingsQueryOptions.queryKey,
      })
    },
  })

  const form = useForm({
    defaultValues: settings
      ? settingsValues(settings)
      : { assignmentReminderHoursBefore: 24 },
    validators: { onSubmit: organizationSettingsFormSchema },
    onSubmit: async ({ value }) => {
      try {
        await save.mutateAsync({
          assignmentReminderHoursBefore: value.assignmentReminderHoursBefore,
        })
        toast.success(t("Organization settings saved"))
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("Unable to save organization settings")
        )
      }
    },
  })

  React.useEffect(() => {
    if (settings) form.reset(settingsValues(settings))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when server settings change
  }, [settings?.id, settings?.updatedAt])

  if (isLoading || !settings) {
    return (
      <p className="max-w-xl px-4 text-sm text-muted-foreground lg:px-6">
        {t("Loading…")}
      </p>
    )
  }

  return (
    <form
      className="max-w-xl space-y-6 px-4 lg:px-6"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        <form.Field name="assignmentReminderHoursBefore">
          {(field) => {
            const invalid =
              field.state.meta.isTouched && field.state.meta.errors.length > 0
            return (
              <Field data-invalid={invalid || undefined}>
                <FieldLabel htmlFor="org-reminder-hours">
                  {t("Assignment reminder lead time (hours)")}
                </FieldLabel>
                <Can I="update" a="OrganizationSettings" passThrough>
                  {({ isAllowed }) => (
                    <Input
                      id="org-reminder-hours"
                      type="number"
                      min={1}
                      max={168}
                      disabled={!isAllowed || save.isPending}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(Number(event.target.value))
                      }
                      aria-invalid={invalid || undefined}
                    />
                  )}
                </Can>
                <FieldDescription>
                  {t(
                    "Default hours before an assignment deadline to remind enrolled learners. Assignments may override this."
                  )}
                </FieldDescription>
                {invalid ? (
                  <FieldError errors={field.state.meta.errors} />
                ) : null}
              </Field>
            )
          }}
        </form.Field>
      </FieldGroup>
      <Can I="update" a="OrganizationSettings">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? t("Saving…") : t("Save settings")}
        </Button>
      </Can>
    </form>
  )
}
