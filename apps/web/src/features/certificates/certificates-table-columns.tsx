import { Link } from "@tanstack/react-router"
import { createColumnHelper } from "@tanstack/react-table"
import { CheckIcon, CopyIcon, DownloadIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { DataTableColumnHeader } from "@/components/table/column-header"
import { createTableSearch } from "@/components/table/create-table-search"
import type { dataTableFeatures } from "@/components/table/data-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/features/i18n/i18n-provider"
import { formatRecordDate } from "@/lib/format"
import {
  getCertificatePdfUrl,
  type Certificate,
  type CertificateStatus,
} from "./certificates-api"

/** The Certificates list's URL state; the server searches, filters and sorts. */
export const certificateTableSearch = createTableSearch({
  fields: [
    { value: "certificateNumber", label: "Certificate number" },
    { value: "employeeName", label: "Learner" },
    { value: "courseTitle", label: "Course" },
    { value: "status", label: "Status" },
    { value: "issuedAt", label: "Issued", kind: "date" },
  ],
  sortFields: ["certificateNumber", "issuedAt"],
  defaultSort: "issuedAt:desc",
})

const STATUS_CLASS: Record<CertificateStatus, string> = {
  issued: "text-emerald-600 dark:text-emerald-400",
  revoked: "text-destructive",
}

function CertificateStatusBadge({ status }: { status: CertificateStatus }) {
  const { t } = useI18n()
  return (
    <Badge variant="outline" className={STATUS_CLASS[status]}>
      {status === "issued" ? t("Issued") : t("Revoked")}
    </Badge>
  )
}

/**
 * The verification code is the value a holder shares so anyone can verify the
 * credential (CRT-006). Surface it here with copy and a prefilled verify link so
 * the "verify by its code" flow is actually reachable from the app.
 */
function CertificatePdfDownloadButton({
  certificateId,
}: {
  certificateId: string
}) {
  const { t } = useI18n()

  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      onClick={async () => {
        const tab = window.open("about:blank", "_blank", "noopener,noreferrer")
        try {
          const { url } = await getCertificatePdfUrl(certificateId)
          if (tab) {
            tab.location.href = url
          } else {
            window.location.assign(url)
          }
        } catch (error) {
          tab?.close()
          toast.error(
            error instanceof Error
              ? error.message
              : t("Unable to download certificate PDF")
          )
        }
      }}
    >
      <DownloadIcon className="size-3" />
      {t("Download PDF")}
    </Button>
  )
}

function VerificationCodeCell({ code }: { code: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard can be unavailable (e.g. insecure context); the code stays
      // visible so it can still be copied manually.
    }
  }

  return (
    <span className="flex items-center gap-1">
      <span className="truncate font-mono text-xs text-muted-foreground">
        {code}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={copy}
        aria-label={copied ? t("Copied") : t("Copy verification code")}
        title={copied ? t("Copied") : t("Copy verification code")}
      >
        {copied ? (
          <CheckIcon className="size-3" />
        ) : (
          <CopyIcon className="size-3" />
        )}
      </Button>
      <Link
        to="/certificates/verify"
        search={{ code }}
        className="text-xs text-primary hover:underline"
      >
        {t("Verify")}
      </Link>
    </span>
  )
}

const columnHelper = createColumnHelper<typeof dataTableFeatures, Certificate>()

export function createCertificatesTableColumns() {
  return columnHelper.columns([
    columnHelper.accessor("certificateNumber", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Certificate" />
      ),
      enableHiding: false,
      cell: ({ row }) => (
        <span className="font-medium tabular-nums">
          {row.original.certificateNumber}
        </span>
      ),
    }),
    columnHelper.accessor("employeeName", {
      header: "Learner",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{row.original.employeeName || "—"}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            {row.original.employeeNumber}
          </span>
        </span>
      ),
    }),
    columnHelper.accessor("courseTitle", {
      header: "Course",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{row.original.courseTitle}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            {row.original.courseCode}
          </span>
        </span>
      ),
    }),
    columnHelper.accessor("verificationCode", {
      header: "Verification code",
      enableSorting: false,
      cell: ({ row }) => (
        <VerificationCodeCell code={row.original.verificationCode} />
      ),
    }),
    columnHelper.accessor("status", {
      header: "Status",
      enableSorting: false,
      cell: ({ row }) => (
        <CertificateStatusBadge status={row.original.status} />
      ),
    }),
    columnHelper.accessor("issuedAt", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Issued" />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {formatRecordDate(row.original.issuedAt)}
        </span>
      ),
    }),
    columnHelper.display({
      id: "pdf",
      header: "PDF",
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) =>
        row.original.status === "issued" ? (
          <CertificatePdfDownloadButton certificateId={row.original.id} />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    }),
  ])
}
