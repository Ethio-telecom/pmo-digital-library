import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ListChecksIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useI18n } from "@/features/i18n/i18n-provider"
import {
  ATTEMPT_STATUS_LABELS,
  type AttemptDetail,
  learnerAssessmentQueryOptions,
  saveAttemptAnswers,
  startAttempt,
  submitAttempt,
} from "./assessments-api"

export type LearnerAssessmentSummary = {
  id: string
  title: string
  lessonId: string | null
  requiredForCompletion: boolean
  passingScorePercent: number
  maxAttempts: number | null
  timeLimitSeconds: number | null
  availableFrom: string | null
  availableUntil: string | null
  attemptCount: number
  latestStatus: string | null
  passed: boolean | null
  scorePercent: number | null
}

export function LearningAssessmentsPanel({
  assessments,
}: {
  assessments: LearnerAssessmentSummary[]
}) {
  const { t } = useI18n()
  const [activeId, setActiveId] = useState<string | null>(
    assessments[0]?.id ?? null
  )
  if (assessments.length === 0) return null

  return (
    <section className="flex flex-col gap-3 rounded-md border p-4">
      <div className="flex items-center gap-2">
        <ListChecksIcon className="size-4 text-muted-foreground" />
        <h2 className="font-heading text-base font-semibold">
          {t("Assessments")}
        </h2>
      </div>
      <ul className="flex flex-col gap-2">
        {assessments.map((item) => (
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
                {item.passed === true ? (
                  <Badge>{t("Passed")}</Badge>
                ) : item.latestStatus ? (
                  <Badge variant="outline">
                    {t(
                      ATTEMPT_STATUS_LABELS[
                        item.latestStatus as keyof typeof ATTEMPT_STATUS_LABELS
                      ] ?? item.latestStatus
                    )}
                  </Badge>
                ) : (
                  <Badge variant="outline">{t("Not started")}</Badge>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {activeId ? <LearningAssessmentAttempt assessmentId={activeId} /> : null}
    </section>
  )
}

function LearningAssessmentAttempt({ assessmentId }: { assessmentId: string }) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery(
    learnerAssessmentQueryOptions(assessmentId)
  )
  const [draft, setDraft] = useState<AttemptDetail | null>(null)

  const start = useMutation({
    mutationFn: () => startAttempt(assessmentId),
    onSuccess: async (attempt) => {
      setDraft(attempt)
      await queryClient.invalidateQueries({ queryKey: ["learning"] })
      await queryClient.invalidateQueries({
        queryKey: ["learning", "assessments", assessmentId],
      })
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to start attempt")
      ),
  })

  const save = useMutation({
    mutationFn: (attempt: AttemptDetail) =>
      saveAttemptAnswers(attempt.id, {
        answers: attempt.answers.map((answer) => ({
          questionId: answer.questionId,
          selectedOptionId: answer.selectedOptionId,
          booleanAnswer: answer.booleanAnswer,
          textAnswer: answer.textAnswer,
        })),
      }),
    onSuccess: (attempt) => {
      setDraft(attempt)
      toast.success(t("Answers saved"))
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to save answers")
      ),
  })

  const submit = useMutation({
    mutationFn: async (attempt: AttemptDetail) => {
      await saveAttemptAnswers(attempt.id, {
        answers: attempt.answers.map((answer) => ({
          questionId: answer.questionId,
          selectedOptionId: answer.selectedOptionId,
          booleanAnswer: answer.booleanAnswer,
          textAnswer: answer.textAnswer,
        })),
      })
      return submitAttempt(attempt.id)
    },
    onSuccess: async (attempt) => {
      setDraft(attempt)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["learning"] }),
        queryClient.invalidateQueries({
          queryKey: ["learning", "assessments", assessmentId],
        }),
      ])
      toast.success(t("Attempt submitted"))
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to submit attempt")
      ),
  })

  if (isLoading || !data) {
    return <p className="text-sm text-muted-foreground">{t("Loading…")}</p>
  }

  const openAttempt = draft ?? null
  const inProgressId = data.attempts?.find(
    (item) => item.status === "in_progress"
  )?.id

  return (
    <div className="flex flex-col gap-3 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-medium">{data.title}</h3>
          <p className="text-sm text-muted-foreground">
            {t("Pass")} {data.passingScorePercent}%
            {data.maxAttempts != null
              ? ` · ${data.attempts?.length ?? 0}/${data.maxAttempts} ${t("attempts")}`
              : ` · ${data.attempts?.length ?? 0} ${t("attempts")}`}
          </p>
        </div>
        {!inProgressId && !openAttempt ? (
          <Button
            size="sm"
            disabled={start.isPending}
            onClick={() => start.mutate()}
          >
            {t("Start attempt")}
          </Button>
        ) : null}
        {inProgressId && !openAttempt ? (
          <Button
            size="sm"
            variant="outline"
            disabled={start.isPending}
            onClick={() => start.mutate()}
          >
            {t("Continue attempt")}
          </Button>
        ) : null}
      </div>

      {data.attempts && data.attempts.length > 0 ? (
        <ul className="text-sm text-muted-foreground">
          {data.attempts.map((attempt, index) => (
            <li key={attempt.id}>
              {t("Attempt")} {index + 1}:{" "}
              {t(ATTEMPT_STATUS_LABELS[attempt.status])}
              {attempt.scorePercent != null
                ? ` · ${attempt.scorePercent}% · ${
                    attempt.passed ? t("Passed") : t("Failed")
                  }`
                : ""}
            </li>
          ))}
        </ul>
      ) : null}

      {openAttempt && openAttempt.status === "in_progress" ? (
        <AttemptAnswerForm
          attempt={openAttempt}
          onChange={setDraft}
          onSave={() => save.mutate(openAttempt)}
          onSubmit={() => submit.mutate(openAttempt)}
          saving={save.isPending}
          submitting={submit.isPending}
        />
      ) : null}
    </div>
  )
}

function AttemptAnswerForm({
  attempt,
  onChange,
  onSave,
  onSubmit,
  saving,
  submitting,
}: {
  attempt: AttemptDetail
  onChange: (attempt: AttemptDetail) => void
  onSave: () => void
  onSubmit: () => void
  saving: boolean
  submitting: boolean
}) {
  const { t } = useI18n()

  function updateAnswer(
    questionId: string,
    patch: Partial<AttemptDetail["answers"][number]>
  ) {
    onChange({
      ...attempt,
      answers: attempt.answers.map((answer) =>
        answer.questionId === questionId ? { ...answer, ...patch } : answer
      ),
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {attempt.assessment.questions.map((question, index) => {
        const answer = attempt.answers.find(
          (item) => item.questionId === question.id
        )
        return (
          <div
            key={question.id}
            className="flex flex-col gap-2 rounded-md border p-3"
          >
            <p className="text-sm font-medium">
              {index + 1}. {question.prompt}
              <span className="text-muted-foreground">
                {" "}
                ({question.marks} {t("marks")})
              </span>
            </p>
            {question.type === "multiple_choice" ? (
              <div className="flex flex-col gap-2">
                {question.options.map((option) => (
                  <div
                    key={option.id}
                    className="flex items-center gap-2 text-sm"
                  >
                    <Checkbox
                      id={`mcq-${question.id}-${option.id}`}
                      checked={answer?.selectedOptionId === option.id}
                      onCheckedChange={(checked) =>
                        updateAnswer(question.id, {
                          selectedOptionId: checked ? option.id : null,
                        })
                      }
                    />
                    <label htmlFor={`mcq-${question.id}-${option.id}`}>
                      {option.label}
                    </label>
                  </div>
                ))}
              </div>
            ) : null}
            {question.type === "true_false" ? (
              <Field>
                <FieldLabel>{t("Answer")}</FieldLabel>
                <Select
                  value={
                    answer?.booleanAnswer == null
                      ? ""
                      : answer.booleanAnswer
                        ? "true"
                        : "false"
                  }
                  onValueChange={(value) =>
                    updateAnswer(question.id, {
                      booleanAnswer: value === "true",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("Select")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="true">{t("True")}</SelectItem>
                      <SelectItem value="false">{t("False")}</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            {question.type === "short_answer" || question.type === "essay" ? (
              <Textarea
                value={answer?.textAnswer ?? ""}
                onChange={(event) =>
                  updateAnswer(question.id, {
                    textAnswer: event.target.value,
                  })
                }
                rows={question.type === "essay" ? 6 : 3}
              />
            ) : null}
          </div>
        )
      })}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={saving || submitting}
          onClick={onSave}
        >
          {t("Save answers")}
        </Button>
        <Button
          type="button"
          disabled={saving || submitting}
          onClick={onSubmit}
        >
          {t("Submit attempt")}
        </Button>
      </div>
    </div>
  )
}
