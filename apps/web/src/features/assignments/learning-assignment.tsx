import { ASSIGNMENT_DEFAULT_ACCEPT_MIME } from "@et/contracts"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ClipboardListIcon } from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { useI18n } from "@/features/i18n/i18n-provider"
import {
  SUBMISSION_STATUS_LABELS,
  learnerAssignmentQueryOptions,
  uploadAssignmentFile,
  upsertAssignmentSubmission,
} from "./assignments-api"

export type LearnerAssignmentSummary = {
  id: string
  title: string
  deadlineAt: string
  maxMarks: number
  allowLate: boolean
  requiredForCompletion: boolean
  submissionStatus: string | null
  gradeMarks: number | null
  submittedAt: string | null
}

export function LearningAssignmentsPanel({
  assignments,
}: {
  assignments: LearnerAssignmentSummary[]
}) {
  const { t } = useI18n()
  const [activeId, setActiveId] = useState<string | null>(
    assignments[0]?.id ?? null
  )
  if (assignments.length === 0) return null

  return (
    <section className="flex flex-col gap-3 rounded-md border p-4">
      <div className="flex items-center gap-2">
        <ClipboardListIcon className="size-4 text-muted-foreground" />
        <h2 className="font-heading text-base font-semibold">
          {t("Assignments")}
        </h2>
      </div>
      <ul className="flex flex-col gap-2">
        {assignments.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm hover:bg-muted/40"
              onClick={() => setActiveId(item.id)}
            >
              <span className="min-w-0 truncate font-medium">{item.title}</span>
              <span className="flex shrink-0 items-center gap-2">
                {item.requiredForCompletion ? (
                  <Badge variant="secondary">{t("Required")}</Badge>
                ) : null}
                {item.submissionStatus === "graded" ? (
                  <Badge>
                    {t("Graded")}
                    {item.gradeMarks != null ? ` · ${item.gradeMarks}` : ""}
                  </Badge>
                ) : item.submissionStatus ? (
                  <Badge variant="outline">
                    {t(
                      SUBMISSION_STATUS_LABELS[
                        item.submissionStatus as keyof typeof SUBMISSION_STATUS_LABELS
                      ] ?? item.submissionStatus
                    )}
                  </Badge>
                ) : (
                  <Badge variant="outline">{t("Not submitted")}</Badge>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {activeId ? <LearningAssignmentWork assignmentId={activeId} /> : null}
    </section>
  )
}

function LearningAssignmentWork({ assignmentId }: { assignmentId: string }) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const { data, isLoading } = useQuery(
    learnerAssignmentQueryOptions(assignmentId)
  )
  const [textAnswer, setTextAnswer] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)

  const submit = useMutation({
    mutationFn: async () => {
      if (!data) throw new Error("Assignment not loaded")
      let objectKey: string | null =
        file == null ? (data.submission?.objectKey ?? null) : null
      if (file) {
        objectKey = await uploadAssignmentFile(assignmentId, file)
      }
      const text =
        textAnswer ?? data.submission?.textAnswer ?? null
      return upsertAssignmentSubmission(assignmentId, {
        textAnswer: text,
        objectKey,
      })
    },
    onSuccess: async () => {
      setFile(null)
      if (fileRef.current) fileRef.current.value = ""
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["learning"] }),
        queryClient.invalidateQueries({
          queryKey: ["learning", "assignments", assignmentId],
        }),
      ])
      toast.success(t("Submission saved"))
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to submit assignment")
      ),
  })

  if (isLoading || !data) {
    return <p className="text-sm text-muted-foreground">{t("Loading…")}</p>
  }

  const locked = data.submission?.status === "graded"
  const draftText = textAnswer ?? data.submission?.textAnswer ?? ""
  const accept =
    data.acceptMimeTypes?.join(",") ??
    ASSIGNMENT_DEFAULT_ACCEPT_MIME.join(",")

  return (
    <div className="flex flex-col gap-3 border-t pt-3">
      <div>
        <h3 className="font-medium">{data.title}</h3>
        <p className="text-sm text-muted-foreground">
          {t("Due")} {new Date(data.deadlineAt).toLocaleString()} ·{" "}
          {data.maxMarks} {t("marks")}
          {data.allowLate ? ` · ${t("Late allowed")}` : ""}
        </p>
      </div>
      {data.instructions ? (
        <p className="whitespace-pre-wrap text-sm">{data.instructions}</p>
      ) : null}

      {data.submission?.status === "graded" ? (
        <div className="rounded-md border px-3 py-2 text-sm">
          <p>
            {t("Grade")}: {data.submission.gradeMarks}/{data.maxMarks}
          </p>
          {data.submission.feedback ? (
            <p className="mt-1 text-muted-foreground">
              {t("Feedback")}: {data.submission.feedback}
            </p>
          ) : null}
        </div>
      ) : null}

      <Field>
        <FieldLabel>{t("Your response")}</FieldLabel>
        <Textarea
          value={draftText}
          disabled={locked}
          onChange={(event) => setTextAnswer(event.target.value)}
          rows={5}
        />
      </Field>
      <Field>
        <FieldLabel>{t("Attach file")}</FieldLabel>
        <input
          ref={fileRef}
          type="file"
          accept={accept}
          disabled={locked}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className="text-sm"
        />
        {data.submission?.objectKey && !file ? (
          <p className="text-xs text-muted-foreground">
            {t("File attached")}
            {data.submission.mimeType ? ` · ${data.submission.mimeType}` : ""}
          </p>
        ) : null}
      </Field>
      {!locked ? (
        <Button
          size="sm"
          disabled={submit.isPending}
          onClick={() => submit.mutate()}
        >
          {data.submission ? t("Update submission") : t("Submit assignment")}
        </Button>
      ) : null}
    </div>
  )
}
