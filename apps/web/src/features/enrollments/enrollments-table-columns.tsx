import { createColumnHelper } from "@tanstack/react-table"
import { createTableSearch } from "@/components/table/create-table-search"
import type { dataTableFeatures } from "@/components/table/data-table"
import { Badge } from "@/components/ui/badge"
import { formatRecordDate } from "@/lib/format"
import { EnrollmentDecisionActions } from "./enrollment-actions"
import {
  ENROLLMENT_STATUS_LABELS,
  type Enrollment,
  type EnrollmentStatus,
} from "./enrollments-api"

/** The Enrollments list's URL state; the server searches, filters and sorts. */
export const enrollmentTableSearch = createTableSearch({
  fields: [
    { value: "employeeNumber", label: "Employee number" },
    { value: "employeeName", label: "Employee name" },
    { value: "courseCode", label: "Course code" },
    { value: "courseTitle", label: "Course title" },
    { value: "status", label: "Status" },
    { value: "createdAt", label: "Enrolled", kind: "date" },
  ],
  sortFields: ["employeeNumber", "courseCode", "status", "createdAt"],
})

const STATUS_CLASS: Record<EnrollmentStatus, string> = {
  active: "text-sky-600 dark:text-sky-400",
  completed: "text-emerald-600 dark:text-emerald-400",
  pending_approval: "text-amber-700 dark:text-amber-400",
  rejected: "text-destructive",
}

function EnrollmentStatusBadge({ status }: { status: EnrollmentStatus }) {
  return (
    <Badge variant="outline" className={STATUS_CLASS[status]}>
      {ENROLLMENT_STATUS_LABELS[status]}
    </Badge>
  )
}

const columnHelper = createColumnHelper<typeof dataTableFeatures, Enrollment>()

export function createEnrollmentsTableColumns() {
  return columnHelper.columns([
    columnHelper.accessor("employeeName", {
      header: "Employee",
      enableHiding: false,
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">
            {row.original.employeeName || "—"}
          </span>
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
      cell: ({ row }) => <EnrollmentStatusBadge status={row.original.status} />,
    }),
    columnHelper.accessor("enrolledAt", {
      header: "Enrolled",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {formatRecordDate(row.original.enrolledAt)}
        </span>
      ),
    }),
    columnHelper.display({
      id: "actions",
      header: "Actions",
      enableHiding: false,
      cell: ({ row }) => (
        <EnrollmentDecisionActions enrollment={row.original} />
      ),
    }),
  ])
}
