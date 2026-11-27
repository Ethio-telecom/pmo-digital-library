import { useSuspenseQuery } from "@tanstack/react-query"
import type { ColumnVisibilityState } from "@tanstack/react-table"
import { useTable } from "@tanstack/react-table"
import { GraduationCapIcon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { DataTable, dataTableFeatures } from "@/components/table/data-table"
import { TableHeader } from "@/components/table/table-header"
import { EnrollForm } from "./enroll-form"
import { enrollmentPageQueryOptions } from "./enrollments-api"
import {
  createEnrollmentsTableColumns,
  enrollmentTableSearch,
} from "./enrollments-table-columns"

const columns = createEnrollmentsTableColumns()

export function EnrollmentsTable() {
  const [columnVisibility, setColumnVisibility] =
    useState<ColumnVisibilityState>({})
  const list = enrollmentTableSearch.useTableSearch()
  const { data: page } = useSuspenseQuery(
    enrollmentPageQueryOptions(list.query)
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
        icon={GraduationCapIcon}
        title="No Enrollments Yet"
        description="No employees are enrolled yet. Enroll the first employee into a published course."
        create={{
          label: "Enroll Employee",
          subject: "Enrollment",
          form: (open, onOpenChange) => (
            <EnrollForm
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
        label="Enrollments"
        searchLabel="Search enrollments by employee or course"
        clearLabel="Clear Enrollment Search"
        search={list.search}
        onSearch={list.setSearch}
        filters={{
          fields: enrollmentTableSearch.fields,
          applied: list.rules,
          onApply: list.setRules,
        }}
        columnLabels={{
          employeeName: "Employee",
          courseTitle: "Course",
          enrolledAt: "Enrolled",
        }}
      >
        <EnrollForm />
      </TableHeader>
      <DataTable table={table} />
    </div>
  )
}
