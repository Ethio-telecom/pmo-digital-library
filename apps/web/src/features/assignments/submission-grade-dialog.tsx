import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useI18n } from "@/features/i18n/i18n-provider"
import { useDialogOpen } from "@/hooks/use-dialog-open"
import {
  type AssignmentSubmission,
  type AssignmentSummary,
  getInstructorSubmissionFileUrl,
  gradeAssignmentSubmission,
} from "./assignments-api"

export function SubmissionGradeDialog({
  assignment,
  submission,
  open: openProp,
  onOpenChange,
}: {
  assignment: AssignmentSummary
  submission: AssignmentSubmission
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const { t } = useI18n()
  const dialog = useDialogOpen(openProp, onOpenChange)
  const queryClient = useQueryClient()
  const [gradeMarks, setGradeMarks] = useState(
    submission.gradeMarks ?? assignment.maxMarks
  )
  const [feedback, setFeedback] = useState(submission.feedback ?? "")

  const grade = useMutation({
    mutationFn: () =>
      gradeAssignmentSubmission(assignment.id, submission.id, {
        gradeMarks,
        feedback: feedback.trim() === "" ? null : feedback,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["assignments"] }),
        queryClient.invalidateQueries({ queryKey: ["learning"] }),
      ])
      toast.success(t("Submission graded"))
      dialog.setOpen(false)
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to grade submission")
      ),
  })

  return (
    <Dialog open={dialog.open} onOpenChange={dialog.setOpen}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-lg flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>{t("Grade submission")}</DialogTitle>
          <DialogDescription>
            {submission.employeeName ??
              submission.employeeNumber ??
              submission.id}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <FieldGroup>
            {submission.textAnswer ? (
              <Field>
                <FieldLabel>{t("Learner text")}</FieldLabel>
                <p className="whitespace-pre-wrap rounded-md border px-3 py-2 text-sm">
                  {submission.textAnswer}
                </p>
              </Field>
            ) : null}
            {submission.objectKey ? (
              <Field>
                <FieldLabel>{t("Attached file")}</FieldLabel>
                <p className="text-sm text-muted-foreground">
                  {submission.mimeType ?? t("File uploaded")}
                  {submission.sizeBytes != null
                    ? ` · ${Math.round(submission.sizeBytes / 1024)} KB`
                    : ""}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2 w-fit"
                  onClick={async () => {
                    try {
                      const { url } = await getInstructorSubmissionFileUrl(
                        assignment.id,
                        submission.id
                      )
                      window.open(url, "_blank", "noopener,noreferrer")
                    } catch (error) {
                      toast.error(
                        error instanceof Error
                          ? error.message
                          : t("Unable to open file")
                      )
                    }
                  }}
                >
                  {t("Open file")}
                </Button>
              </Field>
            ) : null}
            <Field>
              <FieldLabel>
                {t("Grade")} (0–{assignment.maxMarks})
              </FieldLabel>
              <Input
                type="number"
                min={0}
                max={assignment.maxMarks}
                value={gradeMarks}
                onChange={(event) => setGradeMarks(Number(event.target.value))}
              />
            </Field>
            <Field>
              <FieldLabel>{t("Feedback")}</FieldLabel>
              <Textarea
                value={feedback}
                onChange={(event) => setFeedback(event.target.value)}
                rows={4}
              />
            </Field>
          </FieldGroup>
        </div>
        <DialogFooter className="shrink-0 border-t px-6 py-4">
          <DialogClose render={<Button variant="outline" type="button" />}>
            {t("Cancel")}
          </DialogClose>
          <Button
            type="button"
            disabled={grade.isPending}
            onClick={() => grade.mutate()}
          >
            {t("Save grade")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
