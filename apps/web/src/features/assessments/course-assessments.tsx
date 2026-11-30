import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import {
  ListChecksIcon,
  PlusIcon,
  SquarePenIcon,
  Trash2Icon,
} from "lucide-react"
import { useState } from "react"
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Can } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import { AssessmentForm } from "./assessment-form"
import {
  type AssessmentDetail,
  type AssessmentSummary,
  ATTEMPT_STATUS_LABELS,
  type AttemptSummary,
  assessmentAttemptsQueryOptions,
  assessmentQueryOptions,
  courseAssessmentsQueryOptions,
  deleteAssessment,
} from "./assessments-api"
import { AttemptGradeDialog } from "./attempt-grade-dialog"

export function CourseAssessments({ courseId }: { courseId: string }) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const { data: items } = useSuspenseQuery(
    courseAssessmentsQueryOptions(courseId)
  )
  const [createOpen, setCreateOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [gradeAttemptId, setGradeAttemptId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const remove = useMutation({
    mutationFn: (id: string) => deleteAssessment(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["assessments"] })
      setDeleteId(null)
    },
  })

  return (
    <div className="flex flex-col gap-4 px-4 lg:px-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-lg font-semibold">
            {t("Assessments")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(
              "Quizzes and exams with auto-graded and manually graded questions."
            )}
          </p>
        </div>
        <Can I="update" a="Course">
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <PlusIcon data-icon="inline-start" />
            {t("Add assessment")}
          </Button>
        </Can>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("No assessments yet.")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <AssessmentRow
              key={item.id}
              item={item}
              onEdit={() => setEditId(item.id)}
              onDelete={() => setDeleteId(item.id)}
              onGrade={(attemptId) => setGradeAttemptId(attemptId)}
            />
          ))}
        </ul>
      )}

      <AssessmentForm
        courseId={courseId}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
      {editId ? (
        <EditAssessmentDialog
          courseId={courseId}
          assessmentId={editId}
          open={editId != null}
          onOpenChange={(open) => {
            if (!open) setEditId(null)
          }}
        />
      ) : null}
      {gradeAttemptId ? (
        <AttemptGradeDialog
          attemptId={gradeAttemptId}
          open={gradeAttemptId != null}
          onOpenChange={(open) => {
            if (!open) setGradeAttemptId(null)
          }}
        />
      ) : null}
      <ConfirmDeleteDialog
        open={deleteId != null}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null)
        }}
        title={t("Delete assessment?")}
        description={t(
          "This permanently removes the assessment and its questions."
        )}
        onConfirm={async () => {
          if (deleteId) await remove.mutateAsync(deleteId)
        }}
        success={t("Assessment deleted")}
        failure={t("Unable to delete assessment")}
      />
    </div>
  )
}

function AssessmentRow({
  item,
  onEdit,
  onDelete,
  onGrade,
}: {
  item: AssessmentSummary
  onEdit: () => void
  onDelete: () => void
  onGrade: (attemptId: string) => void
}) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const { data: attempts = [] } = useQuery({
    ...assessmentAttemptsQueryOptions(item.id),
    enabled: expanded,
  })
  const pending = attempts.filter(
    (attempt) => attempt.status === "pending_manual_grading"
  )
  const graded = attempts.filter((attempt) => attempt.status === "graded")

  return (
    <li className="rounded-md border">
      <div className="flex flex-wrap items-start justify-between gap-2 px-3 py-3">
        <div className="min-w-0 flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <ListChecksIcon className="size-4 text-muted-foreground" />
            <span className="font-medium">{item.title}</span>
            {item.requiredForCompletion ? (
              <Badge variant="secondary">{t("Required")}</Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {item.questionCount} {t("questions")} · {t("Pass")}{" "}
            {item.passingScorePercent}%
            {item.maxAttempts != null
              ? ` · ${item.maxAttempts} ${t("attempts max")}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? t("Hide attempts") : t("Show attempts")}
          </Button>
          <Can I="update" a="Course">
            <Button size="sm" variant="outline" onClick={onEdit}>
              <SquarePenIcon data-icon="inline-start" />
              {t("Edit")}
            </Button>
            <Button size="sm" variant="outline" onClick={onDelete}>
              <Trash2Icon data-icon="inline-start" />
              {t("Delete")}
            </Button>
          </Can>
        </div>
      </div>
      {expanded ? (
        <div className="border-t px-3 py-2">
          {attempts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("No attempts yet.")}
            </p>
          ) : (
            <>
              <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t("Attempts")} ({attempts.length})
                {pending.length > 0
                  ? ` · ${pending.length} ${t("awaiting grade")}`
                  : ""}
              </p>
              <ul className="flex flex-col gap-1">
                {attempts.map((attempt) => (
                  <AttemptRow
                    key={attempt.id}
                    attempt={attempt}
                    onGrade={
                      attempt.status === "pending_manual_grading" ||
                      attempt.status === "graded"
                        ? () => onGrade(attempt.id)
                        : undefined
                    }
                  />
                ))}
              </ul>
              {graded.length > 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {t("Graded attempts can be released to the learner.")}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </li>
  )
}

function AttemptRow({
  attempt,
  onGrade,
}: {
  attempt: AttemptSummary
  onGrade?: () => void
}) {
  const { t } = useI18n()
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="min-w-0 truncate">
        {attempt.employeeName ?? attempt.employeeNumber ?? attempt.id}
        <span className="text-muted-foreground">
          {" "}
          · {t(ATTEMPT_STATUS_LABELS[attempt.status])}
          {attempt.scorePercent != null ? ` · ${attempt.scorePercent}%` : ""}
        </span>
      </span>
      {onGrade ? (
        <Button size="sm" variant="outline" onClick={onGrade}>
          {attempt.status === "graded" ? t("Release / review") : t("Grade")}
        </Button>
      ) : null}
    </li>
  )
}

function EditAssessmentDialog({
  courseId,
  assessmentId,
  open,
  onOpenChange,
}: {
  courseId: string
  assessmentId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { data, isLoading } = useQuery({
    ...assessmentQueryOptions(assessmentId),
    enabled: open,
  })
  const { data: attempts = [] } = useQuery({
    ...assessmentAttemptsQueryOptions(assessmentId),
    enabled: open,
  })
  if (isLoading || !data) return null
  return (
    <AssessmentForm
      courseId={courseId}
      assessment={data as AssessmentDetail}
      softOnly={attempts.length > 0}
      open={open}
      onOpenChange={onOpenChange}
    />
  )
}
