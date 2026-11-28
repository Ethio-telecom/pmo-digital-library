import { useSuspenseQuery } from "@tanstack/react-query"
import { useNavigate, useSearch } from "@tanstack/react-router"
import type { ColumnVisibilityState } from "@tanstack/react-table"
import { useTable } from "@tanstack/react-table"
import { BookOpenIcon, LayoutGridIcon, ListIcon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { DataTable, dataTableFeatures } from "@/components/table/data-table"
import { DataTablePagination } from "@/components/table/pagination"
import { TableHeader } from "@/components/table/table-header"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/features/i18n/i18n-provider"
import { coursePageQueryOptions } from "./courses-api"
import { CourseCardGrid } from "./courses-card-grid"
import { CoursesForm } from "./courses-form"
import {
  type CourseView,
  courseTableSearch,
  createCoursesTableColumns,
} from "./courses-table-columns"

const columns = createCoursesTableColumns()

type NavigateSearch = (options: {
  to: "."
  search: (previous: Record<string, unknown>) => Record<string, unknown>
}) => Promise<void>

export function CoursesTable() {
  const { t } = useI18n()
  const view = readView(useSearch({ strict: false }) as { view?: unknown })
  const navigate = useNavigate() as unknown as NavigateSearch
  const setView = (next: CourseView) =>
    navigate({
      to: ".",
      search: (previous) => ({ ...previous, view: next }),
    })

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
        showColumns={view === "table"}
        view={
          <fieldset
            className="m-0 flex items-center gap-1 border-0 p-0"
            aria-label={t("Display")}
          >
            <legend className="sr-only">{t("Display")}</legend>
            <Button
              type="button"
              size="sm"
              variant={view === "table" ? "secondary" : "ghost"}
              className="rounded-full"
              aria-pressed={view === "table"}
              onClick={() => setView("table")}
            >
              <ListIcon data-icon="inline-start" />
              {t("Table")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === "cards" ? "secondary" : "ghost"}
              className="rounded-full"
              aria-pressed={view === "cards"}
              onClick={() => setView("cards")}
            >
              <LayoutGridIcon data-icon="inline-start" />
              {t("Cards")}
            </Button>
          </fieldset>
        }
      >
        <CoursesForm />
      </TableHeader>
      {view === "cards" ? (
        <div className="flex flex-col gap-4">
          <CourseCardGrid courses={page.items} />
          <DataTablePagination table={table} />
        </div>
      ) : (
        <DataTable table={table} />
      )}
    </div>
  )
}

function readView(search: { view?: unknown }): CourseView {
  return search.view === "cards" ? "cards" : "table"
}
