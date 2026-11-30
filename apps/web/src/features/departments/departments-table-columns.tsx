import { Link } from "@tanstack/react-router"
import { createColumnHelper } from "@tanstack/react-table"
import { createTableSearch } from "@/components/table/create-table-search"
import type { dataTableFeatures } from "@/components/table/data-table"
import { RowActions } from "@/components/table/row-actions"
import { formatRecordDate } from "@/lib/format"
import type { Department } from "./departments-api"
import { DepartmentsForm } from "./departments-form"

export const departmentTableSearch = createTableSearch({
  fields: [
    { value: "name", label: "Name" },
    { value: "createdAt", label: "Created", kind: "date" },
  ],
  sortFields: ["name", "createdAt"],
  defaultSort: "name",
})

const columnHelper = createColumnHelper<typeof dataTableFeatures, Department>()

export function createDepartmentsTableColumns() {
  return columnHelper.columns([
    columnHelper.accessor("name", {
      header: "Name",
      enableHiding: false,
      cell: ({ row }) => (
        <Link
          to="/departments/$departmentId"
          params={{ departmentId: row.original.id }}
          className="font-medium hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    }),
    columnHelper.accessor("managerName", {
      header: "Manager",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.managerName
            ? `${row.original.managerName}${
                row.original.managerEmployeeNumber
                  ? ` (${row.original.managerEmployeeNumber})`
                  : ""
              }`
            : "—"}
        </span>
      ),
    }),
    columnHelper.accessor("createdAt", {
      header: "Created",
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
          subject="Department"
          record={row.original}
          view={
            <Link
              to="/departments/$departmentId"
              params={{ departmentId: row.original.id }}
            />
          }
          edit={(open, onOpenChange) => (
            <DepartmentsForm
              department={row.original}
              open={open}
              onOpenChange={onOpenChange}
              showTrigger={false}
            />
          )}
        />
      ),
    }),
  ])
}
