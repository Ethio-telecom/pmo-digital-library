import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { ClipboardListIcon, PlusIcon, SquarePenIcon } from "lucide-react"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Can } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import { AssignmentForm } from "./assignment-form"
import {
  type AssignmentSubmission,
  type AssignmentSummary,
  assignmentSubmissionsQueryOptions,
  courseAssignmentsQueryOptions,
  SUBMISSION_STATUS_LABELS,
} from "./assignments-api"
import { SubmissionGradeDialog } from "./submission-grade-dialog"

export function CourseAssignments({ courseId }: { courseId: string }) {
  const { t } = useI18n()
  const { data: items } = useSuspenseQuery(
    courseAssignmentsQueryOptions(courseId)
  )
  const [createOpen, setCreateOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [gradeTarget, setGradeTarget] = useState<{
    assignment: AssignmentSummary
    submission: AssignmentSubmission
  } | null>(null)

  return (
    <div className="flex flex-col gap-4 px-4 lg:px-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-lg font-semibold">
            {t("Assignments")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(
              "Written or file submissions with instructor grading and feedback."
            )}
          </p>
        </div>
        <Can I="update" a="Course">
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <PlusIcon data-icon="inline-start" />
            {t("Add assignment")}
          </Button>
        </Can>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("No assignments yet.")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <AssignmentRow
              key={item.id}
              item={item}
              onEdit={() => setEditId(item.id)}
              onGrade={(submission) =>
                setGradeTarget({ assignment: item, submission })
              }
            />
          ))}
        </ul>
      )}

      <AssignmentForm
        courseId={courseId}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
      {editId ? (
        <EditAssignmentDialog
          courseId={courseId}
          assignmentId={editId}
          open={editId != null}
          onOpenChange={(open) => {
            if (!open) setEditId(null)
          }}
        />
      ) : null}
      {gradeTarget ? (
        <SubmissionGradeDialog
          assignment={gradeTarget.assignment}
          submission={gradeTarget.submission}
          open={gradeTarget != null}
          onOpenChange={(open) => {
            if (!open) setGradeTarget(null)
          }}
        />
      ) : null}
    </div>
  )
}

function AssignmentRow({
  item,
  onEdit,
  onGrade,
}: {
  item: AssignmentSummary
  onEdit: () => void
  onGrade: (submission: AssignmentSubmission) => void
}) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const submissionsQuery = useQuery({
    ...assignmentSubmissionsQueryOptions(item.id),
    enabled: expanded,
  })
  const submissions = submissionsQuery.data ?? []
  const pending = submissions.filter(
    (submission) => submission.status === "submitted"
  )
  const submissionsPanelId = `assignment-submissions-${item.id}`

  return (
    <li className="rounded-md border">
      <div className="flex flex-wrap items-start justify-between gap-2 px-3 py-3">
        <div className="min-w-0 flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardListIcon className="size-4 text-muted-foreground" />
            <span className="font-medium">{item.title}</span>
            {item.requiredForCompletion ? (
              <Badge variant="secondary">{t("Required")}</Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {t("Due")} {new Date(item.deadlineAt).toLocaleString()} ·{" "}
            {item.maxMarks} {t("marks")}
            {item.allowLate ? ` · ${t("Late allowed")}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            aria-expanded={expanded}
            aria-controls={submissionsPanelId}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? t("Hide submissions") : t("Show submissions")}
          </Button>
          <Can I="update" a="Course">
            <Button size="sm" variant="outline" onClick={onEdit}>
              <SquarePenIcon data-icon="inline-start" />
              {t("Edit")}
            </Button>
          </Can>
        </div>
      </div>
      {expanded ? (
        <div id={submissionsPanelId} className="border-t px-3 py-2">
          {submissionsQuery.isPending ? (
            <p className="text-sm text-muted-foreground">{t("Loading…")}</p>
          ) : submissionsQuery.isError ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-destructive">
                {submissionsQuery.error instanceof Error
                  ? submissionsQuery.error.message
                  : t("Unable to load submissions")}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void submissionsQuery.refetch()}
              >
                {t("Retry")}
              </Button>
            </div>
          ) : submissions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("No submissions yet.")}
            </p>
          ) : (
            <>
              <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t("Submissions")} ({submissions.length})
                {pending.length > 0
                  ? ` · ${pending.length} ${t("awaiting grade")}`
                  : ""}
              </p>
              <ul className="flex flex-col gap-1">
                {submissions.map((submission) => (
                  <li
                    key={submission.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <span className="min-w-0 truncate">
                      {submission.employeeName ??
                        submission.employeeNumber ??
                        submission.id}
                      <span className="text-muted-foreground">
                        {" "}
                        · {t(SUBMISSION_STATUS_LABELS[submission.status])}
                        {submission.gradeMarks != null
                          ? ` · ${submission.gradeMarks}/${item.maxMarks}`
                          : ""}
                      </span>
                    </span>
                    <Can I="update" a="Course">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onGrade(submission)}
                      >
                        {submission.status === "graded"
                          ? t("Review")
                          : t("Grade")}
                      </Button>
                    </Can>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </li>
  )
}

function EditAssignmentDialog({
  courseId,
  assignmentId,
  open,
  onOpenChange,
}: {
  courseId: string
  assignmentId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { data, isLoading } = useQuery({
    ...courseAssignmentsQueryOptions(courseId),
    enabled: open,
  })
  const assignment = data?.find((item) => item.id === assignmentId)
  if (isLoading || !assignment) return null
  return (
    <AssignmentForm
      courseId={courseId}
      assignment={assignment}
      open={open}
      onOpenChange={onOpenChange}
    />
  )
}
