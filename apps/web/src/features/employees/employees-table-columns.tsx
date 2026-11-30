import { createColumnHelper } from "@tanstack/react-table"
import { createTableSearch } from "@/components/table/create-table-search"
import type { dataTableFeatures } from "@/components/table/data-table"
import { RowActions } from "@/components/table/row-actions"
import { formatRecordDate } from "@/lib/format"
import type { Employee } from "./employees-api"
import { EmployeesForm } from "./employees-form"

/** The Employees list's URL state; the server searches, filters and sorts. */
export const employeeTableSearch = createTableSearch({
  fields: [
    { value: "employeeNumber", label: "Employee number" },
    { value: "name", label: "Name" },
    { value: "email", label: "Email" },
    { value: "sectionName", label: "Section" },
    { value: "departmentName", label: "Department" },
    { value: "createdAt", label: "Joined", kind: "date" },
  ],
  sortFields: ["employeeNumber", "name", "email", "createdAt"],
})

const columnHelper = createColumnHelper<typeof dataTableFeatures, Employee>()

export function createEmployeesTableColumns() {
  return columnHelper.columns([
    columnHelper.accessor("employeeNumber", {
      header: "Employee number",
      enableHiding: false,
      cell: ({ row }) => (
        <span className="font-medium tabular-nums">
          {row.original.employeeNumber}
        </span>
      ),
    }),
    columnHelper.accessor("name", {
      header: "Name",
      cell: ({ row }) => <span>{row.original.name}</span>,
    }),
    columnHelper.accessor("email", {
      header: "Email",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.email}</span>
      ),
    }),
    columnHelper.accessor("sectionName", {
      header: "Section",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.sectionName ?? "—"}
        </span>
      ),
    }),
    columnHelper.accessor("departmentName", {
      header: "Department",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.departmentName ?? "—"}
        </span>
      ),
    }),
    columnHelper.accessor("createdAt", {
      header: "Joined",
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
          subject="Employee"
          record={row.original}
          edit={(open, onOpenChange) => (
            <EmployeesForm
              employee={row.original}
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
