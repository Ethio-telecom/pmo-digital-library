import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { PageHeader } from "@/components/page-header"
import { RecordDetails } from "@/components/record-details"
import { RouteError } from "@/components/route-error"
import { Button } from "@/components/ui/button"
import { requirePageAbility } from "@/features/authz"
import { libraryDocumentQueryOptions } from "@/features/library"

export const Route = createFileRoute("/_main/library/$documentId")({
  beforeLoad: ({ context }) =>
    requirePageAbility(context.rules, "read", "LibraryDocument"),
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(
      libraryDocumentQueryOptions(params.documentId)
    ),
  errorComponent: RouteError,
  component: LibraryDocumentPage,
})

function LibraryDocumentPage() {
  const { documentId } = Route.useParams()
  const { data: document } = useSuspenseQuery(
    libraryDocumentQueryOptions(documentId)
  )
  const version =
    document.versions.find(
      (item) =>
        item.id === (document as { currentVersionId?: string }).currentVersionId
    ) ?? document.versions[0]
  return (
    <div className="flex flex-col gap-4 pt-2 pb-4 lg:pt-3 lg:pb-6">
      <PageHeader title="Document" subtitle="Library document details." />
      <RecordDetails
        title={document.title}
        actions={
          <>
            {document.allowedActions.view ? (
              <Button size="sm" variant="outline" disabled>
                View PDF
              </Button>
            ) : null}
            {document.allowedActions.download ? (
              <Button size="sm" variant="outline" disabled>
                Download
              </Button>
            ) : null}
          </>
        }
        description={document.description ?? undefined}
        badges={
          document.isImportant ? (
            <span className="rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800">
              Important
            </span>
          ) : undefined
        }
        fields={[
          { label: "Author", value: document.author ?? "Not specified" },
          {
            label: "Category",
            value: document.category?.name ?? "Not specified",
          },
          {
            label: "Department",
            value: document.issuingDepartment?.name ?? "Not specified",
          },
          { label: "Language", value: document.language ?? "Not specified" },
          { label: "Tags", value: document.tags.join(", ") || "None" },
          {
            label: "File",
            value: version
              ? `${version.fileName} (${version.mimeType}, ${version.sizeBytes} bytes)`
              : "Unavailable",
          },
        ]}
      />
    </div>
  )
}
