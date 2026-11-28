import { Link } from "@tanstack/react-router"
import { createColumnHelper } from "@tanstack/react-table"
import { DataTableColumnHeader } from "@/components/table/column-header"
import { createTableSearch } from "@/components/table/create-table-search"
import type { dataTableFeatures } from "@/components/table/data-table"
import { RowActions } from "@/components/table/row-actions"
import { formatRecordDate } from "@/lib/format"
import { CourseStatusBadge, DeliveryTypeBadge } from "./course-values"
import type { Course } from "./courses-api"
import { CoursesForm } from "./courses-form"

/** How the Courses list is displayed; the table stays the admin default. */
export type CourseView = "table" | "cards"

/** The Courses list's URL state; the server searches, filters and sorts. */
export const courseTableSearch = createTableSearch({
  fields: [
    { value: "code", label: "Code" },
    { value: "title", label: "Title" },
    { value: "status", label: "Status" },
    { value: "delivery", label: "Delivery" },
    { value: "createdAt", label: "Created", kind: "date" },
  ],
  sortFields: ["code", "title", "status", "createdAt", "updatedAt"],
})

const columnHelper = createColumnHelper<typeof dataTableFeatures, Course>()

export function createCoursesTableColumns() {
  return columnHelper.columns([
    columnHelper.accessor("code", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Code" />
      ),
      enableHiding: false,
      cell: ({ row }) => (
        <Link
          to="/courses/$courseId"
          params={{ courseId: row.original.id }}
          className="font-medium tabular-nums hover:underline"
        >
          {row.original.code}
        </Link>
      ),
    }),
    columnHelper.accessor("title", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Title" />
      ),
      cell: ({ row }) => (
        <Link
          to="/courses/$courseId"
          params={{ courseId: row.original.id }}
          className="hover:underline"
        >
          {row.original.title}
        </Link>
      ),
    }),
    columnHelper.accessor("status", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Status" />
      ),
      cell: ({ row }) => <CourseStatusBadge status={row.original.status} />,
    }),
    columnHelper.accessor("deliveryType", {
      header: "Delivery",
      enableSorting: false,
      cell: ({ row }) => <DeliveryTypeBadge type={row.original.deliveryType} />,
    }),
    columnHelper.accessor("capacity", {
      header: "Capacity",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="tabular-nums text-muted-foreground">
          {row.original.capacity ?? "Unlimited"}
        </span>
      ),
    }),
    columnHelper.accessor("createdAt", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Created" />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {formatRecordDate(row.original.createdAt)}
        </span>
      ),
    }),
    columnHelper.display({
      id: "actions",
      cell: ({ row }) => (
        <RowActions
          subject="Course"
          view={
            <Link
              to="/courses/$courseId"
              params={{ courseId: row.original.id }}
            />
          }
          edit={(open, onOpenChange) => (
            <CoursesForm
              course={row.original}
              open={open}
              onOpenChange={onOpenChange}
            />
          )}
        />
      ),
    }),
  ])
}
