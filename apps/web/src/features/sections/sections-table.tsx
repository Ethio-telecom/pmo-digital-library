import { useSuspenseQuery } from "@tanstack/react-query"
import type { ColumnVisibilityState } from "@tanstack/react-table"
import { useTable } from "@tanstack/react-table"
import { LayersIcon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { DataTable, dataTableFeatures } from "@/components/table/data-table"
import { TableHeader } from "@/components/table/table-header"
import { sectionPageQueryOptions } from "./sections-api"
import { SectionsForm } from "./sections-form"
import {
  createSectionsTableColumns,
  sectionTableSearch,
} from "./sections-table-columns"

const columns = createSectionsTableColumns()

export function SectionsTable({ departmentId }: { departmentId: string }) {
  const [columnVisibility, setColumnVisibility] =
    useState<ColumnVisibilityState>({})
  const list = sectionTableSearch.useTableSearch()
  const { data: page } = useSuspenseQuery(
    sectionPageQueryOptions({ ...list.query, departmentId })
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
        icon={LayersIcon}
        title="No Sections Yet"
        description="Create a section to group employees within this department."
        create={{
          label: "Add Section",
          subject: "Section",
          form: (open, onOpenChange) => (
            <SectionsForm
              departmentId={departmentId}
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
    <div className="flex w-full flex-col justify-start gap-3 px-4 lg:px-6">
      <TableHeader
        table={table}
        label="Sections"
        searchLabel="Search sections by name"
        clearLabel="Clear Section Search"
        search={list.search}
        onSearch={list.setSearch}
        filters={{
          fields: sectionTableSearch.fields,
          applied: list.rules,
          onApply: list.setRules,
        }}
        columnLabels={{
          name: "Name",
          managerName: "Manager",
          createdAt: "Created",
        }}
      >
        <SectionsForm departmentId={departmentId} />
      </TableHeader>
      <DataTable table={table} />
    </div>
  )
}
