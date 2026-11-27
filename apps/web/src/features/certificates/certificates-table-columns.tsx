import { createColumnHelper } from "@tanstack/react-table"
import { createTableSearch } from "@/components/table/create-table-search"
import type { dataTableFeatures } from "@/components/table/data-table"
import { Badge } from "@/components/ui/badge"
import { formatRecordDate } from "@/lib/format"
import type { Certificate, CertificateStatus } from "./certificates-api"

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
  return (
    <Badge variant="outline" className={STATUS_CLASS[status]}>
      {status === "issued" ? "Issued" : "Revoked"}
    </Badge>
  )
}

const columnHelper = createColumnHelper<typeof dataTableFeatures, Certificate>()

export function createCertificatesTableColumns() {
  return columnHelper.columns([
    columnHelper.accessor("certificateNumber", {
      header: "Certificate",
      enableHiding: false,
      cell: ({ row }) => (
        <span className="font-medium tabular-nums">
          {row.original.certificateNumber}
        </span>
      ),
    }),
    columnHelper.accessor("employeeName", {
      header: "Learner",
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
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{row.original.courseTitle}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            {row.original.courseCode}
          </span>
        </span>
      ),
    }),
    columnHelper.accessor("status", {
      header: "Status",
      cell: ({ row }) => (
        <CertificateStatusBadge status={row.original.status} />
      ),
    }),
    columnHelper.accessor("issuedAt", {
      header: "Issued",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {formatRecordDate(row.original.issuedAt)}
        </span>
      ),
    }),
  ])
}
