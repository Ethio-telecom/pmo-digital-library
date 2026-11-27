import { useQuery } from "@tanstack/react-query"
import {
  AwardIcon,
  CheckCircle2Icon,
  SearchIcon,
  XCircleIcon,
} from "lucide-react"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useI18n } from "@/features/i18n/i18n-provider"
import { formatRecordDate } from "@/lib/format"
import {
  type CertificateVerification,
  certificateVerifyQueryOptions,
} from "./certificates-api"

/**
 * Public certificate lookup: enter a verification code and see valid details or
 * a clear invalid result. Unknown codes (404) are surfaced as "invalid", not as
 * an error, since that is the expected outcome for a bad code (CRT-006).
 */
export function CertificateVerifyForm({
  initialCode,
}: Readonly<{ initialCode?: string }>) {
  const { t } = useI18n()
  const [input, setInput] = useState(initialCode ?? "")
  const [code, setCode] = useState(initialCode ?? "")

  const { data, isFetching, error } = useQuery({
    ...certificateVerifyQueryOptions(code),
    enabled: code.length > 0,
  })

  const notFound =
    error instanceof Error && (error as { status?: number }).status === 404

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10 lg:px-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <AwardIcon className="size-6" />
        </span>
        <h1 className="font-heading text-xl font-semibold tracking-tight">
          {t("Verify a Certificate")}
        </h1>
        <p className="max-w-lg text-sm text-muted-foreground">
          {t(
            "Enter the verification code printed on a certificate to confirm it was issued by us."
          )}
        </p>
      </div>

      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          setCode(input.trim())
        }}
      >
        <Input
          aria-label={t("Verification code")}
          placeholder={t("Verification code")}
          value={input}
          onChange={(event) => setInput(event.target.value)}
        />
        <Button
          type="submit"
          disabled={input.trim().length === 0 || isFetching}
        >
          <SearchIcon data-icon="inline-start" />
          {isFetching ? t("Checking...") : t("Verify")}
        </Button>
      </form>

      <div role="status" aria-live="polite" className="contents">
        {code.length > 0 && !isFetching ? (
          notFound ? (
            <InvalidResult />
          ) : data ? (
            <ValidResult certificate={data} />
          ) : error ? (
            <p className="text-center text-sm text-destructive">
              {error instanceof Error ? error.message : t("Unable to verify")}
            </p>
          ) : null
        ) : null}
      </div>
    </div>
  )
}

function ValidResult({
  certificate,
}: Readonly<{ certificate: CertificateVerification }>) {
  const { t } = useI18n()
  const valid = certificate.valid
  return (
    <div
      className={
        valid
          ? "flex flex-col gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-5"
          : "flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-5"
      }
    >
      <div className="flex items-center gap-2">
        {valid ? (
          <CheckCircle2Icon className="size-5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <XCircleIcon className="size-5 text-destructive" />
        )}
        <span className="font-medium">
          {valid
            ? t("This certificate is valid.")
            : t("This certificate is no longer valid.")}
        </span>
        <Badge variant="outline" className="ml-auto">
          {certificate.status === "issued" ? t("Issued") : t("Revoked")}
        </Badge>
      </div>
      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <Detail
          label={t("Certificate number")}
          value={certificate.certificateNumber}
        />
        <Detail label={t("Learner")} value={certificate.learnerName} />
        <Detail label={t("Course")} value={certificate.courseTitle} />
        <Detail
          label={t("Issued")}
          value={formatRecordDate(certificate.issuedAt)}
        />
      </dl>
    </div>
  )
}

function InvalidResult() {
  const { t } = useI18n()
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-5 text-center">
      <XCircleIcon className="size-5 text-destructive" />
      <span className="font-medium">
        {t("No certificate was found for that code.")}
      </span>
      <span className="text-sm text-muted-foreground">
        {t("Check the code and try again.")}
      </span>
    </div>
  )
}

function Detail({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium wrap-break-word">{value || "—"}</dd>
    </div>
  )
}
