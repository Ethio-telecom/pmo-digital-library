import { useSuspenseQuery } from "@tanstack/react-query"
import type { ColumnVisibilityState } from "@tanstack/react-table"
import { useTable } from "@tanstack/react-table"
import { Building2Icon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { DataTable, dataTableFeatures } from "@/components/table/data-table"
import { TableHeader } from "@/components/table/table-header"
import { departmentPageQueryOptions } from "./departments-api"
import { DepartmentsForm } from "./departments-form"
import {
  createDepartmentsTableColumns,
  departmentTableSearch,
} from "./departments-table-columns"

const columns = createDepartmentsTableColumns()

export function DepartmentsTable() {
  const [columnVisibility, setColumnVisibility] =
    useState<ColumnVisibilityState>({})
  const list = departmentTableSearch.useTableSearch()
  const { data: page } = useSuspenseQuery(
    departmentPageQueryOptions(list.query)
  )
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
        icon={Building2Icon}
        title="No Departments Yet"
        description="Create a department to group employees and assign a manager."
        create={{
          label: "Add Department",
          subject: "Department",
          form: (open, onOpenChange) => (
            <DepartmentsForm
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
        label="Departments"
        searchLabel="Search departments by name"
        clearLabel="Clear Department Search"
        search={list.search}
        onSearch={list.setSearch}
        filters={{
          fields: departmentTableSearch.fields,
          applied: list.rules,
          onApply: list.setRules,
        }}
        columnLabels={{
          name: "Name",
          managerName: "Manager",
          createdAt: "Created",
        }}
      >
        <DepartmentsForm />
      </TableHeader>
      <DataTable table={table} />
    </div>
  )
}
