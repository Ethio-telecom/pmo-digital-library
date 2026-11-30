import { useSuspenseQuery } from "@tanstack/react-query"
import type { ColumnVisibilityState } from "@tanstack/react-table"
import { useTable } from "@tanstack/react-table"
import { IdCardIcon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { DataTable, dataTableFeatures } from "@/components/table/data-table"
import { TableHeader } from "@/components/table/table-header"
import { employeePageQueryOptions } from "./employees-api"
import { EmployeesForm } from "./employees-form"
import {
  createEmployeesTableColumns,
  employeeTableSearch,
} from "./employees-table-columns"

const columns = createEmployeesTableColumns()

export function EmployeesTable() {
  const [columnVisibility, setColumnVisibility] =
    useState<ColumnVisibilityState>({})
  const list = employeeTableSearch.useTableSearch()
  const { data: page } = useSuspenseQuery(employeePageQueryOptions(list.query))
  const table = useTable({
    features: dataTableFeatures,
    data: page.items,
    columns,
    state: {
      sorting: list.sorting,
      columnVisibility,
      pagination: list.pagination,
    },
    getRowId: (row) => row.id,
    onSortingChange: list.setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onPaginationChange: list.setPagination,
    manualPagination: true,
    manualSorting: true,
    rowCount: page.total,
  })

  if (list.search === "" && page.total === 0) {
    return (
      <EmptyState
        icon={IdCardIcon}
        title="No Employees Yet"
        description="No employee profiles exist. Add the first employee to get started."
        create={{
          label: "Add Employee",
          subject: "Employee",
          form: (open, onOpenChange) => (
            <EmployeesForm
              open={open}
              onOpenChange={onOpenChange}
              showTrigger={false}
            />
          ),
        }}
      />
    )
  }

  return (
    <div className="flex w-full flex-col justify-start gap-3">
      <TableHeader
        table={table}
        label="Employees"
        searchLabel="Search employees by number, name, or email"
        clearLabel="Clear Employee Search"
        search={list.search}
        onSearch={list.setSearch}
        filters={{
          fields: employeeTableSearch.fields,
          applied: list.rules,
          onApply: list.setRules,
        }}
        columnLabels={{
          employeeNumber: "Employee number",
          sectionName: "Section",
          departmentName: "Department",
          createdAt: "Joined",
        }}
      >
        <EmployeesForm />
      </TableHeader>
      <DataTable table={table} />
    </div>
  )
}
