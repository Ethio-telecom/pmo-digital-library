import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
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
import { useState } from "react"
import {
  attemptQueryOptions,
  gradeAttempt,
  releaseAttempt,
} from "./assessments-api"

export function AttemptGradeDialog({
  attemptId,
  open: openProp,
  onOpenChange,
}: {
  attemptId: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const { t } = useI18n()
  const dialog = useDialogOpen(openProp, onOpenChange)
  const queryClient = useQueryClient()
  const { data: attempt, isLoading } = useQuery({
    ...attemptQueryOptions(attemptId),
    enabled: dialog.open,
  })
  const [grades, setGrades] = useState<
    Record<string, { marksAwarded: number; feedback: string }>
  >({})

  const subjective =
    attempt?.assessment.questions.filter(
      (question) =>
        question.type === "short_answer" || question.type === "essay"
    ) ?? []

  const grade = useMutation({
    mutationFn: () =>
      gradeAttempt(attemptId, {
        answers: subjective.map((question) => ({
          questionId: question.id,
          marksAwarded:
            grades[question.id]?.marksAwarded ??
            attempt?.answers.find((answer) => answer.questionId === question.id)
              ?.marksAwarded ??
            0,
          feedback:
            grades[question.id]?.feedback ??
            attempt?.answers.find((answer) => answer.questionId === question.id)
              ?.feedback ??
            null,
        })),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["assessments"] })
      toast.success(t("Attempt graded"))
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to grade attempt")
      ),
  })

  const release = useMutation({
    mutationFn: () => releaseAttempt(attemptId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["assessments"] }),
        queryClient.invalidateQueries({ queryKey: ["learning"] }),
      ])
      toast.success(t("Results released"))
      dialog.setOpen(false)
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to release results")
      ),
  })

  return (
    <Dialog open={dialog.open} onOpenChange={dialog.setOpen}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>{t("Grade attempt")}</DialogTitle>
          <DialogDescription>
            {attempt
              ? `${attempt.assessment.title} · ${attempt.status}`
              : t("Loading attempt…")}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-6 py-4">
          {isLoading || !attempt ? (
            <p className="text-sm text-muted-foreground">{t("Loading…")}</p>
          ) : (
            <FieldGroup>
              {subjective.map((question) => {
                const answer = attempt.answers.find(
                  (item) => item.questionId === question.id
                )
                const draft = grades[question.id]
                return (
                  <div
                    key={question.id}
                    className="flex flex-col gap-2 rounded-md border p-3"
                  >
                    <p className="text-sm font-medium">{question.prompt}</p>
                    <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                      {answer?.textAnswer || t("(No answer)")}
                    </p>
                    <Field>
                      <FieldLabel>
                        {t("Marks")} (0–{question.marks})
                      </FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        max={question.marks}
                        value={
                          draft?.marksAwarded ?? answer?.marksAwarded ?? 0
                        }
                        onChange={(event) =>
                          setGrades((current) => ({
                            ...current,
                            [question.id]: {
                              marksAwarded: Number(event.target.value),
                              feedback:
                                draft?.feedback ?? answer?.feedback ?? "",
                            },
                          }))
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel>{t("Feedback")}</FieldLabel>
                      <Textarea
                        value={draft?.feedback ?? answer?.feedback ?? ""}
                        onChange={(event) =>
                          setGrades((current) => ({
                            ...current,
                            [question.id]: {
                              marksAwarded:
                                draft?.marksAwarded ??
                                answer?.marksAwarded ??
                                0,
                              feedback: event.target.value,
                            },
                          }))
                        }
                      />
                    </Field>
                  </div>
                )
              })}
              {attempt.scorePercent != null ? (
                <p className="text-sm">
                  {t("Score")}: {attempt.scorePercent}% ·{" "}
                  {attempt.passed ? t("Passed") : t("Failed")}
                </p>
              ) : null}
            </FieldGroup>
          )}
        </div>
        <DialogFooter className="shrink-0 border-t px-6 py-4">
          <DialogClose render={<Button variant="outline" />}>
            {t("Close")}
          </DialogClose>
          {attempt?.status === "pending_manual_grading" ||
          attempt?.status === "graded" ? (
            <Button
              disabled={grade.isPending || subjective.length === 0}
              onClick={() => grade.mutate()}
            >
              {t("Save grades")}
            </Button>
          ) : null}
          {attempt?.status === "graded" ? (
            <Button
              disabled={release.isPending}
              onClick={() => release.mutate()}
            >
              {t("Release results")}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
