import { useSuspenseQuery } from "@tanstack/react-query"
import type { ColumnVisibilityState } from "@tanstack/react-table"
import { useTable } from "@tanstack/react-table"
import { AwardIcon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { DataTable, dataTableFeatures } from "@/components/table/data-table"
import { TableHeader } from "@/components/table/table-header"
import { certificatePageQueryOptions } from "./certificates-api"
import {
  certificateTableSearch,
  createCertificatesTableColumns,
} from "./certificates-table-columns"

const columns = createCertificatesTableColumns()

export function CertificatesTable() {
  const [columnVisibility, setColumnVisibility] =
    useState<ColumnVisibilityState>({})
  const list = certificateTableSearch.useTableSearch()
  const { data: page } = useSuspenseQuery(
    certificatePageQueryOptions(list.query)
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
        icon={AwardIcon}
        title="No Certificates Yet"
        description="Certificates are issued automatically when a learner completes all mandatory lessons of an enrolled course."
      />
    )
  }

  return (
    <div className="flex w-full flex-col justify-start gap-3">
      <TableHeader
        table={table}
        label="Certificates"
        searchLabel="Search certificates by number, learner or course"
        clearLabel="Clear Certificate Search"
        search={list.search}
        onSearch={list.setSearch}
        filters={{
          fields: certificateTableSearch.fields,
          applied: list.rules,
          onApply: list.setRules,
        }}
        columnLabels={{
          certificateNumber: "Certificate",
          employeeName: "Learner",
          courseTitle: "Course",
          issuedAt: "Issued",
        }}
      />
      <DataTable table={table} />
    </div>
  )
}
