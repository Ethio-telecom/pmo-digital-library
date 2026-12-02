import { useForm } from "@tanstack/react-form"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ImageIcon, XIcon } from "lucide-react"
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
  type CertificateTemplate,
  certificateTemplateInputSchema,
  certificateTemplateQueryOptions,
  updateCertificateTemplate,
  uploadCertificateLogo,
} from "./certificate-template-api"

/** Form values always include logoObjectKey; API schema keeps it optional for omit-on-PUT. */
const certificateTemplateFormSchema = certificateTemplateInputSchema.extend({
  logoObjectKey: z.union([z.string().trim().min(1).max(512), z.null()]),
})

function templateValues(template: CertificateTemplate) {
  return {
    title: template.title,
    issuerName: template.issuerName,
    logoObjectKey: template.logoObjectKey,
  }
}

export function CertificateTemplateForm() {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const { data: template, isLoading } = useQuery(
    certificateTemplateQueryOptions
  )
  const [pendingLogoObjectKey, setPendingLogoObjectKey] = React.useState<
    string | null | undefined
  >(undefined)
  const [uploadingLogo, setUploadingLogo] = React.useState(false)

  const save = useMutation({
    mutationFn: updateCertificateTemplate,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: certificateTemplateQueryOptions.queryKey,
      })
    },
  })

  const form = useForm({
    defaultValues: template
      ? templateValues(template)
      : { title: "", issuerName: "", logoObjectKey: null as string | null },
    validators: { onSubmit: certificateTemplateFormSchema },
    onSubmit: async ({ value }) => {
      try {
        await save.mutateAsync({
          title: value.title,
          issuerName: value.issuerName,
          logoObjectKey:
            pendingLogoObjectKey !== undefined
              ? pendingLogoObjectKey
              : value.logoObjectKey,
        })
        setPendingLogoObjectKey(undefined)
        toast.success(t("Certificate template saved"))
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("Unable to save certificate template")
        )
      }
    },
  })

  React.useEffect(() => {
    if (template) {
      form.reset(templateValues(template))
      setPendingLogoObjectKey(undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when server template changes
  }, [template?.id, template?.updatedAt])

  if (isLoading || !template) {
    return (
      <p className="max-w-xl px-4 text-sm text-muted-foreground lg:px-6">
        {t("Loading…")}
      </p>
    )
  }

  const hasLogo =
    pendingLogoObjectKey !== undefined
      ? pendingLogoObjectKey != null
      : template.logoObjectKey != null

  return (
    <form
      className="max-w-xl space-y-6 px-4 lg:px-6"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <Can I="update" a="CertificateTemplate" passThrough>
        {({ isAllowed }) => (
          <>
            <FieldGroup>
              <form.Field name="title">
                {(field) => (
                  <Field data-invalid={field.state.meta.errors.length > 0}>
                    <FieldLabel htmlFor="certificate-template-title">
                      {t("Certificate title")}
                    </FieldLabel>
                    <Input
                      id="certificate-template-title"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      disabled={!isAllowed}
                      readOnly={!isAllowed}
                    />
                    <FieldError errors={field.state.meta.errors} />
                  </Field>
                )}
              </form.Field>
              <form.Field name="issuerName">
                {(field) => (
                  <Field data-invalid={field.state.meta.errors.length > 0}>
                    <FieldLabel htmlFor="certificate-template-issuer">
                      {t("Issuer name")}
                    </FieldLabel>
                    <Input
                      id="certificate-template-issuer"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      disabled={!isAllowed}
                      readOnly={!isAllowed}
                    />
                    <FieldDescription>
                      {t("Shown on issued PDF certificates.")}
                    </FieldDescription>
                    <FieldError errors={field.state.meta.errors} />
                  </Field>
                )}
              </form.Field>
              <Field>
                <FieldLabel htmlFor="certificate-template-logo">
                  {t("Logo")}
                </FieldLabel>
                <FieldDescription>
                  {t("Optional PNG or JPEG (max 2 MB).")}
                </FieldDescription>
                {isAllowed ? (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingLogo}
                      onClick={() =>
                        document
                          .getElementById("certificate-template-logo")
                          ?.click()
                      }
                    >
                      <ImageIcon className="size-4" />
                      {uploadingLogo
                        ? t("Uploading…")
                        : hasLogo
                          ? t("Replace logo")
                          : t("Upload logo")}
                    </Button>
                    <input
                      id="certificate-template-logo"
                      type="file"
                      accept="image/png,image/jpeg"
                      className="sr-only"
                      onChange={async (event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ""
                        if (!file) return
                        setUploadingLogo(true)
                        try {
                          const objectKey = await uploadCertificateLogo(file)
                          setPendingLogoObjectKey(objectKey)
                          toast.success(t("Logo uploaded"))
                        } catch (error) {
                          toast.error(
                            error instanceof Error
                              ? error.message
                              : t("Logo upload failed")
                          )
                        } finally {
                          setUploadingLogo(false)
                        }
                      }}
                    />
                    {hasLogo ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setPendingLogoObjectKey(null)}
                      >
                        <XIcon className="size-4" />
                        {t("Remove logo")}
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <p className="pt-2 text-sm text-muted-foreground">
                    {hasLogo
                      ? t("A logo is currently set for new certificates.")
                      : t("No logo set.")}
                  </p>
                )}
              </Field>
            </FieldGroup>
            {isAllowed ? (
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? t("Saving…") : t("Save template")}
              </Button>
            ) : null}
          </>
        )}
      </Can>
    </form>
  )
}
