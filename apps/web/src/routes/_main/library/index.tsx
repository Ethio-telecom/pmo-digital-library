import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { SearchIcon } from "lucide-react"
import { useState } from "react"
import { PageHeader } from "@/components/page-header"
import { RouteError } from "@/components/route-error"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { CanView, requirePageAbility } from "@/features/authz"
import { libraryDocumentsQueryOptions } from "@/features/library"

export const Route = createFileRoute("/_main/library/")({
  beforeLoad: ({ context }) =>
    requirePageAbility(context.rules, "read", "LibraryDocument"),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      libraryDocumentsQueryOptions({ page: 1, perPage: 50 })
    ),
  errorComponent: RouteError,
  component: LibraryPage,
})

function LibraryPage() {
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState("")
  const [subcategory, setSubcategory] = useState("")
  const [page, setPage] = useState(1)
  const perPage = 20
  const filters = [
    ...(category
      ? [{ field: "category", operator: "equals", value: category }]
      : []),
    ...(subcategory
      ? [{ field: "subcategory", operator: "equals", value: subcategory }]
      : []),
  ]
  const { data } = useSuspenseQuery(
    libraryDocumentsQueryOptions({ page, perPage, search, filters })
  )
  const pageCount = Math.max(1, Math.ceil(data.total / perPage))
  return (
    <CanView a="LibraryDocument">
      <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
        <PageHeader
          title="Digital Library"
          subtitle="Browse documents available to you."
        />
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative min-w-64 max-w-md flex-1">
            <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="Search documents"
            />
          </div>
          <Input
            className="w-44"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value)
              setPage(1)
            }}
            placeholder="Category"
          />
          <Input
            className="w-44"
            value={subcategory}
            onChange={(event) => {
              setSubcategory(event.target.value)
              setPage(1)
            }}
            placeholder="Subcategory"
          />
        </div>
        {data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No documents found.</p>
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              {data.items.map((document) => (
                <Link
                  key={document.id}
                  to="/library/$documentId"
                  params={{ documentId: document.id }}
                  className="rounded-lg border p-4 hover:bg-muted/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-medium">{document.title}</h2>
                      {document.description ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          {document.description}
                        </p>
                      ) : null}
                    </div>
                    {document.isImportant ? (
                      <span className="rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800">
                        Important
                      </span>
                    ) : null}
                  </div>
                </Link>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                Page {page} of {pageCount}
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= pageCount}
                  onClick={() =>
                    setPage((current) => Math.min(pageCount, current + 1))
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </CanView>
  )
}
