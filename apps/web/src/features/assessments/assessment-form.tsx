import { useForm } from "@tanstack/react-form"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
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
import { useDialogOpen } from "@/hooks/use-dialog-open"
import {
  type AssessmentDetail,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  createAssessment,
  updateAssessment,
} from "./assessments-api"

const questionSchema = z.object({
  type: z.enum(QUESTION_TYPES),
  prompt: z.string().trim().min(1, "Question prompt is required.").max(5000),
  marks: z.number().int().min(1).max(1000),
  correctBoolean: z.boolean(),
  correctOptionIndex: z.number().int().min(0),
  options: z.array(z.object({ label: z.string() })),
})

const formSchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(120),
  passingScorePercent: z.number().int().min(0).max(100),
  maxAttempts: z.string(),
  requiredForCompletion: z.boolean(),
  questions: z.array(questionSchema).min(1),
})

type FormValues = z.output<typeof formSchema>

function emptyQuestion(): FormValues["questions"][number] {
  return {
    type: "multiple_choice",
    prompt: "",
    marks: 1,
    options: [{ label: "" }, { label: "" }],
    correctOptionIndex: 0,
    correctBoolean: true,
  }
}

function valuesFrom(assessment?: AssessmentDetail): FormValues {
  if (!assessment) {
    return {
      title: "",
      passingScorePercent: 70,
      maxAttempts: "",
      requiredForCompletion: false,
      questions: [emptyQuestion()],
    }
  }
  return {
    title: assessment.title,
    passingScorePercent: assessment.passingScorePercent,
    maxAttempts:
      assessment.maxAttempts != null ? String(assessment.maxAttempts) : "",
    requiredForCompletion: assessment.requiredForCompletion,
    questions: assessment.questions.map((question) => ({
      type: question.type,
      prompt: question.prompt,
      marks: question.marks,
      options: question.options.map((option) => ({ label: option.label })),
      correctOptionIndex: Math.max(
        0,
        question.options.findIndex(
          (option) => option.id === question.correctOptionId
        )
      ),
      correctBoolean: question.correctBoolean ?? true,
    })),
  }
}

function toInput(value: FormValues) {
  return {
    title: value.title,
    lessonId: null as string | null,
    passingScorePercent: value.passingScorePercent,
    maxAttempts:
      value.maxAttempts.trim() === "" ? null : Number(value.maxAttempts),
    requiredForCompletion: value.requiredForCompletion,
    questions: value.questions.map((question) => ({
      type: question.type,
      prompt: question.prompt,
      marks: question.marks,
      options:
        question.type === "multiple_choice" ? question.options : undefined,
      correctOptionIndex:
        question.type === "multiple_choice"
          ? question.correctOptionIndex
          : undefined,
      correctBoolean:
        question.type === "true_false" ? question.correctBoolean : undefined,
    })),
  }
}

export function AssessmentForm({
  courseId,
  assessment,
  softOnly = false,
  open: openProp,
  onOpenChange,
}: {
  courseId: string
  assessment?: AssessmentDetail
  softOnly?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const { t } = useI18n()
  const isEdit = assessment != null
  const dialog = useDialogOpen(openProp, onOpenChange)
  const { open } = dialog
  const queryClient = useQueryClient()
  const formId = isEdit
    ? `assessment-form-${assessment.id}`
    : "assessment-form"

  const save = useMutation({
    mutationFn: (value: FormValues) => {
      const input = toInput(value)
      return isEdit
        ? updateAssessment(
            assessment.id,
            softOnly
              ? { requiredForCompletion: value.requiredForCompletion }
              : input
          )
        : createAssessment(courseId, input)
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["assessments"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["learning"] }),
      ])
      toast.success(isEdit ? t("Assessment updated") : t("Assessment created"))
      dialog.setOpen(false)
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to save assessment")
      ),
  })

  const form = useForm({
    defaultValues: valuesFrom(assessment),
    validators: softOnly ? undefined : { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      await save.mutateAsync(value)
    },
  })

  return (
    <Dialog open={open} onOpenChange={dialog.setOpen}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>
            {isEdit ? t("Edit Assessment") : t("New Assessment")}
          </DialogTitle>
          <DialogDescription>
            {softOnly
              ? t(
                  "Attempts exist — you can only change required-for-completion."
                )
              : t(
                  "Add multiple-choice, true/false, and short-answer or essay questions."
                )}
          </DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto px-6 py-4"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            void form.handleSubmit()
          }}
        >
          <FieldGroup>
            <form.Field name="title">
              {(field) => (
                <Field>
                  <FieldLabel>{t("Title")}</FieldLabel>
                  <Input
                    value={field.state.value}
                    disabled={softOnly}
                    onBlur={field.handleBlur}
                    onChange={(event) =>
                      field.handleChange(event.target.value)
                    }
                  />
                  <FieldError errors={field.state.meta.errors} />
                </Field>
              )}
            </form.Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <form.Field name="passingScorePercent">
                {(field) => (
                  <Field>
                    <FieldLabel>{t("Passing score %")}</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={field.state.value}
                      disabled={softOnly}
                      onChange={(event) =>
                        field.handleChange(Number(event.target.value))
                      }
                    />
                  </Field>
                )}
              </form.Field>
              <form.Field name="maxAttempts">
                {(field) => (
                  <Field>
                    <FieldLabel>{t("Max attempts")}</FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      placeholder={t("Unlimited")}
                      value={field.state.value}
                      disabled={softOnly}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                    />
                  </Field>
                )}
              </form.Field>
            </div>
            <form.Field name="requiredForCompletion">
              {(field) => (
                <Field orientation="horizontal">
                  <Checkbox
                    checked={field.state.value}
                    onCheckedChange={(checked) =>
                      field.handleChange(checked === true)
                    }
                  />
                  <FieldLabel>
                    {t("Required to complete the course")}
                  </FieldLabel>
                </Field>
              )}
            </form.Field>
            {!softOnly ? (
              <form.Field name="questions" mode="array">
                {(field) => (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-medium">{t("Questions")}</h3>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => field.pushValue(emptyQuestion())}
                      >
                        <PlusIcon data-icon="inline-start" />
                        {t("Add question")}
                      </Button>
                    </div>
                    {field.state.value.map((question, index) => (
                      <div
                        key={index}
                        className="flex flex-col gap-3 rounded-md border p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium">
                            {t("Question")} {index + 1}
                          </p>
                          {field.state.value.length > 1 ? (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => field.removeValue(index)}
                            >
                              <Trash2Icon />
                            </Button>
                          ) : null}
                        </div>
                        <form.Field name={`questions[${index}].type`}>
                          {(typeField) => (
                            <Field>
                              <FieldLabel>{t("Type")}</FieldLabel>
                              <Select
                                value={typeField.state.value}
                                onValueChange={(value) =>
                                  typeField.handleChange(
                                    value as FormValues["questions"][number]["type"]
                                  )
                                }
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    {QUESTION_TYPES.map((type) => (
                                      <SelectItem key={type} value={type}>
                                        {t(QUESTION_TYPE_LABELS[type])}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            </Field>
                          )}
                        </form.Field>
                        <form.Field name={`questions[${index}].prompt`}>
                          {(promptField) => (
                            <Field>
                              <FieldLabel>{t("Prompt")}</FieldLabel>
                              <Textarea
                                value={promptField.state.value}
                                onChange={(event) =>
                                  promptField.handleChange(event.target.value)
                                }
                              />
                            </Field>
                          )}
                        </form.Field>
                        <form.Field name={`questions[${index}].marks`}>
                          {(marksField) => (
                            <Field>
                              <FieldLabel>{t("Marks")}</FieldLabel>
                              <Input
                                type="number"
                                min={1}
                                value={marksField.state.value}
                                onChange={(event) =>
                                  marksField.handleChange(
                                    Number(event.target.value)
                                  )
                                }
                              />
                            </Field>
                          )}
                        </form.Field>
                        {question.type === "multiple_choice" ? (
                          <>
                            <form.Field
                              name={`questions[${index}].options`}
                              mode="array"
                            >
                              {(optionsField) => (
                                <div className="flex flex-col gap-2">
                                  <FieldLabel>{t("Options")}</FieldLabel>
                                  {optionsField.state.value.map(
                                    (_, optionIndex) => (
                                      <div
                                        key={optionIndex}
                                        className="flex gap-2"
                                      >
                                        <form.Field
                                          name={`questions[${index}].options[${optionIndex}].label`}
                                        >
                                          {(labelField) => (
                                            <Input
                                              value={labelField.state.value}
                                              placeholder={`${t("Option")} ${optionIndex + 1}`}
                                              onChange={(event) =>
                                                labelField.handleChange(
                                                  event.target.value
                                                )
                                              }
                                            />
                                          )}
                                        </form.Field>
                                        {optionsField.state.value.length >
                                        2 ? (
                                          <Button
                                            type="button"
                                            size="icon-sm"
                                            variant="ghost"
                                            onClick={() =>
                                              optionsField.removeValue(
                                                optionIndex
                                              )
                                            }
                                          >
                                            <Trash2Icon />
                                          </Button>
                                        ) : null}
                                      </div>
                                    )
                                  )}
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      optionsField.pushValue({ label: "" })
                                    }
                                  >
                                    {t("Add option")}
                                  </Button>
                                </div>
                              )}
                            </form.Field>
                            <form.Field
                              name={`questions[${index}].correctOptionIndex`}
                            >
                              {(correctField) => (
                                <Field>
                                  <FieldLabel>{t("Correct option")}</FieldLabel>
                                  <Input
                                    type="number"
                                    min={0}
                                    value={correctField.state.value}
                                    onChange={(event) =>
                                      correctField.handleChange(
                                        Number(event.target.value)
                                      )
                                    }
                                  />
                                </Field>
                              )}
                            </form.Field>
                          </>
                        ) : null}
                        {question.type === "true_false" ? (
                          <form.Field
                            name={`questions[${index}].correctBoolean`}
                          >
                            {(correctField) => (
                              <Field>
                                <FieldLabel>{t("Correct answer")}</FieldLabel>
                                <Select
                                  value={
                                    correctField.state.value ? "true" : "false"
                                  }
                                  onValueChange={(value) =>
                                    correctField.handleChange(value === "true")
                                  }
                                >
                                  <SelectTrigger>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectGroup>
                                      <SelectItem value="true">
                                        {t("True")}
                                      </SelectItem>
                                      <SelectItem value="false">
                                        {t("False")}
                                      </SelectItem>
                                    </SelectGroup>
                                  </SelectContent>
                                </Select>
                              </Field>
                            )}
                          </form.Field>
                        ) : null}
                        {question.type === "short_answer" ||
                        question.type === "essay" ? (
                          <p className="text-sm text-muted-foreground">
                            {t(
                              "Learners enter a written answer; you grade it manually."
                            )}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </form.Field>
            ) : null}
          </FieldGroup>
        </form>
        <DialogFooter className="shrink-0 border-t px-6 py-4">
          <DialogClose render={<Button variant="outline" />}>
            {t("Cancel")}
          </DialogClose>
          <Button type="submit" form={formId} disabled={save.isPending}>
            {isEdit ? t("Save") : t("Create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
