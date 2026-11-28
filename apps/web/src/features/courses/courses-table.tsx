import { useSuspenseQuery } from "@tanstack/react-query"
import type { ColumnVisibilityState } from "@tanstack/react-table"
import { useTable } from "@tanstack/react-table"
import { BookOpenIcon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { DataTable, dataTableFeatures } from "@/components/table/data-table"
import { TableHeader } from "@/components/table/table-header"
import { coursePageQueryOptions } from "./courses-api"
import { CoursesForm } from "./courses-form"
import {
  courseTableSearch,
  createCoursesTableColumns,
} from "./courses-table-columns"

const columns = createCoursesTableColumns()

export function CoursesTable() {
  const [columnVisibility, setColumnVisibility] =
    useState<ColumnVisibilityState>({})
  const list = courseTableSearch.useTableSearch()
  const { data: page } = useSuspenseQuery(coursePageQueryOptions(list.query))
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
        icon={BookOpenIcon}
        title="No Courses Yet"
        description="No courses exist. Create the first course to start authoring."
        create={{
          label: "Add Course",
          subject: "Course",
          form: (open, onOpenChange) => (
            <CoursesForm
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
        label="Courses"
        searchLabel="Search courses by code or title"
        clearLabel="Clear Course Search"
        search={list.search}
        onSearch={list.setSearch}
        filters={{
          fields: courseTableSearch.fields,
          applied: list.rules,
          onApply: list.setRules,
        }}
        columnLabels={{ deliveryType: "Delivery", createdAt: "Created" }}
      >
        <CoursesForm />
      </TableHeader>
      <DataTable table={table} />
    </div>
  )
}
