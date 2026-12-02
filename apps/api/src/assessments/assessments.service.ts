import { AuthzService, an } from "@et/authz"
import type {
  AssessmentInput,
  AssessmentUpdateInput,
  AttemptAnswersInput,
  GradeAttemptInput,
} from "@et/contracts"
import {
  assessment,
  assessmentAnswer,
  assessmentAttempt,
  assessmentQuestion,
  assessmentQuestionOption,
  course,
  type DatabaseTransaction,
  db,
  employee,
  enrollment,
  lesson,
  user,
} from "@et/db"
import {
  forwardRef,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from "@nestjs/common"
import { and, asc, count, eq, type SQL, sql } from "drizzle-orm"
import { type AuditRecorder, InjectAudit } from "../common/audit.port.js"
import { EnrollmentsService } from "../enrollments/enrollments.service.js"
import { apiError } from "../http/api-error.js"
import { NotificationDispatcher } from "../notifications/notification-dispatcher.service.js"

const SUBJECTIVE_TYPES = new Set(["short_answer", "essay"])

type QuestionInput = AssessmentInput["questions"][number]

type LoadedQuestion = {
  id: string
  type: string
  prompt: string
  position: number
  marks: number
  correctOptionId: string | null
  correctBoolean: boolean | null
  options: Array<{ id: string; label: string; position: number }>
}

function isSubjective(type: string) {
  return SUBJECTIVE_TYPES.has(type)
}

function serializeQuestion(
  question: LoadedQuestion,
  options: { includeKeys: boolean }
) {
  return {
    id: question.id,
    type: question.type,
    prompt: question.prompt,
    position: question.position,
    marks: question.marks,
    options: question.options
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((option) => ({
        id: option.id,
        label: option.label,
        position: option.position,
      })),
    ...(options.includeKeys
      ? {
          correctOptionId: question.correctOptionId,
          correctBoolean: question.correctBoolean,
        }
      : {}),
  }
}

@Injectable()
export class AssessmentsService {
  private readonly logger = new Logger(AssessmentsService.name)

  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(forwardRef(() => EnrollmentsService))
    private readonly enrollments: EnrollmentsService,
    @Inject(NotificationDispatcher)
    private readonly notifications: NotificationDispatcher,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  async listForCourse(courseId: string, conditions: SQL) {
    const courseRow = await db.query.course.findFirst({
      where: and(conditions, eq(course.id, courseId)),
      columns: { id: true },
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    const rows = await db.query.assessment.findMany({
      where: eq(assessment.courseId, courseId),
      orderBy: [asc(assessment.createdAt)],
      with: {
        questions: {
          columns: { id: true },
        },
      },
    })
    return rows.map((row) => ({
      id: row.id,
      courseId: row.courseId,
      lessonId: row.lessonId,
      title: row.title,
      passingScorePercent: row.passingScorePercent,
      maxAttempts: row.maxAttempts,
      timeLimitSeconds: row.timeLimitSeconds,
      availableFrom: row.availableFrom,
      availableUntil: row.availableUntil,
      requiredForCompletion: row.requiredForCompletion,
      questionCount: row.questions.length,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))
  }

  async findOneInstructor(id: string, conditions: SQL) {
    const row = await this.loadAssessment(id)
    await this.assertCourseReadable(row.courseId, conditions)
    return this.serializeAssessment(row, { includeKeys: true })
  }

  async create(actorId: string, courseId: string, input: AssessmentInput) {
    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, courseId),
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    await this.authz.assert(actorId, "update", an("Course", courseRow))
    await this.assertLessonOnCourse(input.lessonId ?? null, courseId)

    const assessmentId = crypto.randomUUID()
    return await db.transaction(async (tx) => {
      await tx.insert(assessment).values({
        id: assessmentId,
        courseId,
        lessonId: input.lessonId ?? null,
        title: input.title,
        passingScorePercent: input.passingScorePercent,
        maxAttempts: input.maxAttempts ?? null,
        timeLimitSeconds: input.timeLimitSeconds ?? null,
        availableFrom: input.availableFrom ?? null,
        availableUntil: input.availableUntil ?? null,
        requiredForCompletion: input.requiredForCompletion,
        createdBy: actorId,
      })
      await this.insertQuestions(tx, assessmentId, input.questions)
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSESSMENT_CREATED",
          resourceType: "assessment",
          resourceId: assessmentId,
          newValues: {
            courseId,
            title: input.title,
            requiredForCompletion: input.requiredForCompletion,
          },
        },
        tx
      )
      const created = await this.loadAssessment(assessmentId, tx)
      return this.serializeAssessment(created, { includeKeys: true })
    })
  }

  async update(
    actorId: string,
    id: string,
    input: AssessmentUpdateInput,
    conditions: SQL
  ) {
    const existing = await this.loadAssessment(id)
    await this.assertCourseReadable(existing.courseId, conditions)
    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, existing.courseId),
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    await this.authz.assert(actorId, "update", an("Course", courseRow))

    const attemptCount = await this.countAttempts(id)
    const wantsLockedChange =
      input.title != null ||
      input.lessonId !== undefined ||
      input.passingScorePercent != null ||
      input.maxAttempts !== undefined ||
      input.timeLimitSeconds !== undefined ||
      input.availableFrom !== undefined ||
      input.questions != null

    if (attemptCount > 0 && wantsLockedChange) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "Only availability end and required-for-completion can change after attempts exist."
      )
    }

    if (input.lessonId !== undefined) {
      await this.assertLessonOnCourse(input.lessonId, existing.courseId)
    }

    return await db.transaction(async (tx) => {
      await tx
        .update(assessment)
        .set({
          ...(input.title != null ? { title: input.title } : {}),
          ...(input.lessonId !== undefined ? { lessonId: input.lessonId } : {}),
          ...(input.passingScorePercent != null
            ? { passingScorePercent: input.passingScorePercent }
            : {}),
          ...(input.maxAttempts !== undefined
            ? { maxAttempts: input.maxAttempts }
            : {}),
          ...(input.timeLimitSeconds !== undefined
            ? { timeLimitSeconds: input.timeLimitSeconds }
            : {}),
          ...(input.availableFrom !== undefined
            ? { availableFrom: input.availableFrom }
            : {}),
          ...(input.availableUntil !== undefined
            ? { availableUntil: input.availableUntil }
            : {}),
          ...(input.requiredForCompletion != null
            ? { requiredForCompletion: input.requiredForCompletion }
            : {}),
        })
        .where(eq(assessment.id, id))

      if (input.questions && attemptCount === 0) {
        await tx
          .delete(assessmentQuestion)
          .where(eq(assessmentQuestion.assessmentId, id))
        await this.insertQuestions(tx, id, input.questions)
      }

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSESSMENT_UPDATED",
          resourceType: "assessment",
          resourceId: id,
          newValues: input,
        },
        tx
      )
      const updated = await this.loadAssessment(id, tx)
      return this.serializeAssessment(updated, { includeKeys: true })
    })
  }

  async remove(actorId: string, id: string, conditions: SQL) {
    const existing = await this.loadAssessment(id)
    await this.assertCourseReadable(existing.courseId, conditions)
    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, existing.courseId),
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    await this.authz.assert(actorId, "update", an("Course", courseRow))
    if ((await this.countAttempts(id)) > 0) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "Cannot delete an assessment that has attempts."
      )
    }
    await db.transaction(async (tx) => {
      await tx.delete(assessment).where(eq(assessment.id, id))
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSESSMENT_DELETED",
          resourceType: "assessment",
          resourceId: id,
          newValues: { courseId: existing.courseId },
        },
        tx
      )
    })
    return { ok: true as const }
  }

  async listAttempts(assessmentId: string, conditions: SQL) {
    const row = await this.loadAssessment(assessmentId)
    await this.assertCourseReadable(row.courseId, conditions)
    const attempts = await db
      .select({
        id: assessmentAttempt.id,
        assessmentId: assessmentAttempt.assessmentId,
        enrollmentId: assessmentAttempt.enrollmentId,
        status: assessmentAttempt.status,
        scorePercent: assessmentAttempt.scorePercent,
        passed: assessmentAttempt.passed,
        startedAt: assessmentAttempt.startedAt,
        submittedAt: assessmentAttempt.submittedAt,
        gradedAt: assessmentAttempt.gradedAt,
        releasedAt: assessmentAttempt.releasedAt,
        employeeNumber: employee.employeeNumber,
        employeeName: user.name,
        employeeEmail: user.email,
        answerCount: sql<number>`(
          select count(*)::int from ${assessmentAnswer}
          where ${assessmentAnswer.attemptId} = ${assessmentAttempt.id}
        )`.mapWith(Number),
      })
      .from(assessmentAttempt)
      .innerJoin(enrollment, eq(enrollment.id, assessmentAttempt.enrollmentId))
      .innerJoin(employee, eq(employee.id, enrollment.employeeId))
      .leftJoin(user, eq(user.id, employee.id))
      .where(eq(assessmentAttempt.assessmentId, assessmentId))
      .orderBy(asc(assessmentAttempt.startedAt))
    return attempts
  }

  async learnerView(actorId: string, assessmentId: string, conditions: SQL) {
    const row = await this.loadAssessment(assessmentId)
    const enrollmentRow = await this.requireOwnContentEnrollment(
      actorId,
      row.courseId,
      conditions
    )
    const attempts = await db.query.assessmentAttempt.findMany({
      where: and(
        eq(assessmentAttempt.assessmentId, assessmentId),
        eq(assessmentAttempt.enrollmentId, enrollmentRow.id)
      ),
      orderBy: [asc(assessmentAttempt.startedAt)],
    })
    const open = attempts.find((item) => item.status === "in_progress")
    if (open) {
      await this.autoSubmitIfExpired(open.id)
    }
    const refreshed = await db.query.assessmentAttempt.findMany({
      where: and(
        eq(assessmentAttempt.assessmentId, assessmentId),
        eq(assessmentAttempt.enrollmentId, enrollmentRow.id)
      ),
      orderBy: [asc(assessmentAttempt.startedAt)],
    })
    const showKeys = refreshed.some((item) => item.status === "released")
    return {
      ...this.serializeAssessment(row, { includeKeys: showKeys }),
      enrollmentId: enrollmentRow.id,
      attempts: refreshed.map((item) =>
        this.serializeAttemptSummary(item, { revealScore: true })
      ),
    }
  }

  async startAttempt(actorId: string, assessmentId: string, conditions: SQL) {
    const row = await this.loadAssessment(assessmentId)
    const enrollmentRow = await this.requireActiveEnrollment(
      actorId,
      row.courseId,
      conditions
    )
    await this.authz.assert(actorId, "update", an("Enrollment", enrollmentRow))
    this.assertWithinWindow(row)

    // Expire any open attempt before locking so the count stays accurate.
    const openBefore = await db.query.assessmentAttempt.findFirst({
      columns: { id: true },
      where: and(
        eq(assessmentAttempt.assessmentId, assessmentId),
        eq(assessmentAttempt.enrollmentId, enrollmentRow.id),
        eq(assessmentAttempt.status, "in_progress")
      ),
    })
    if (openBefore) {
      await this.autoSubmitIfExpired(openBefore.id)
    }

    return await db.transaction(async (tx) => {
      // Serialize starts per enrollment so maxAttempts / single in_progress hold.
      const [lockedEnrollment] = await tx
        .select()
        .from(enrollment)
        .where(eq(enrollment.id, enrollmentRow.id))
        .for("update")
      if (lockedEnrollment?.status !== "active") {
        apiError(
          HttpStatus.BAD_REQUEST,
          "Attempts are only available on an active enrollment."
        )
      }

      const existing = await tx.query.assessmentAttempt.findMany({
        where: and(
          eq(assessmentAttempt.assessmentId, assessmentId),
          eq(assessmentAttempt.enrollmentId, enrollmentRow.id)
        ),
      })
      const inProgress = existing.find((item) => item.status === "in_progress")
      if (inProgress) {
        return this.loadAttemptDetail(inProgress.id, {
          includeKeys: false,
          revealResults: false,
          tx,
        })
      }
      if (row.maxAttempts != null && existing.length >= row.maxAttempts) {
        apiError(HttpStatus.BAD_REQUEST, "Maximum attempts reached.")
      }

      const attemptId = crypto.randomUUID()
      const startedAt = new Date()
      await tx.insert(assessmentAttempt).values({
        id: attemptId,
        assessmentId,
        enrollmentId: enrollmentRow.id,
        status: "in_progress",
        startedAt,
      })
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSESSMENT_ATTEMPT_STARTED",
          resourceType: "assessment_attempt",
          resourceId: attemptId,
          newValues: { assessmentId, enrollmentId: enrollmentRow.id },
        },
        tx
      )
      return this.loadAttemptDetail(attemptId, {
        includeKeys: false,
        revealResults: false,
        tx,
      })
    })
  }

  async saveAnswers(
    actorId: string,
    attemptId: string,
    input: AttemptAnswersInput,
    conditions: SQL
  ) {
    // Ownership before any side effect (including expiry auto-submit).
    await this.requireOwnAttempt(actorId, attemptId, conditions)
    await this.autoSubmitIfExpired(attemptId)
    const attempt = await this.requireOwnInProgressAttempt(
      actorId,
      attemptId,
      conditions
    )
    const questions = await this.loadQuestions(attempt.assessmentId)
    return await db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(assessmentAttempt)
        .where(eq(assessmentAttempt.id, attemptId))
        .for("update")
      if (locked?.status !== "in_progress") {
        apiError(
          HttpStatus.BAD_REQUEST,
          "This attempt is no longer in progress."
        )
      }
      await this.upsertAnswers(tx, attemptId, questions, input.answers)
      return this.loadAttemptDetail(attemptId, {
        includeKeys: false,
        revealResults: false,
        tx,
      })
    })
  }

  async submitAttempt(actorId: string, attemptId: string, conditions: SQL) {
    // Ownership before expiry auto-submit or any payload return.
    await this.requireOwnAttempt(actorId, attemptId, conditions)
    await this.autoSubmitIfExpired(attemptId)
    const attempt = await this.requireOwnAttempt(actorId, attemptId, conditions)
    if (attempt.status !== "in_progress") {
      return this.loadAttemptDetail(attemptId, {
        includeKeys: false,
        revealResults: attempt.status === "released",
      })
    }
    return await db.transaction(async (tx) => {
      await this.finalizeSubmit(tx, actorId, attemptId)
      return this.loadAttemptDetail(attemptId, {
        includeKeys: false,
        revealResults: false,
        tx,
      })
    })
  }

  async gradeAttempt(
    actorId: string,
    attemptId: string,
    input: GradeAttemptInput,
    conditions: SQL
  ) {
    const attempt = await db.query.assessmentAttempt.findFirst({
      where: eq(assessmentAttempt.id, attemptId),
      with: { assessment: true },
    })
    if (!attempt) {
      apiError(HttpStatus.NOT_FOUND, "Attempt not found")
    }
    await this.assertCourseReadable(attempt.assessment.courseId, conditions)
    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, attempt.assessment.courseId),
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    await this.authz.assert(actorId, "update", an("Course", courseRow))
    if (
      attempt.status !== "pending_manual_grading" &&
      attempt.status !== "graded"
    ) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "Only attempts awaiting grading can be graded."
      )
    }

    const questions = await this.loadQuestions(attempt.assessmentId)
    const subjective = questions.filter((question) =>
      isSubjective(question.type)
    )
    const byId = new Map(questions.map((question) => [question.id, question]))
    for (const grade of input.answers) {
      const question = byId.get(grade.questionId)
      if (!question || !isSubjective(question.type)) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "Grade only subjective questions on this attempt."
        )
      }
      if (grade.marksAwarded > question.marks) {
        apiError(
          HttpStatus.BAD_REQUEST,
          `Marks for a question cannot exceed ${question.marks}.`
        )
      }
    }
    const gradedIds = new Set(input.answers.map((item) => item.questionId))
    if (subjective.some((question) => !gradedIds.has(question.id))) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "Grade every subjective question before finishing."
      )
    }

    return await db.transaction(async (tx) => {
      for (const grade of input.answers) {
        await tx
          .update(assessmentAnswer)
          .set({
            marksAwarded: grade.marksAwarded,
            feedback: grade.feedback ?? null,
          })
          .where(
            and(
              eq(assessmentAnswer.attemptId, attemptId),
              eq(assessmentAnswer.questionId, grade.questionId)
            )
          )
      }
      const { scorePercent, passed } = await this.computeScore(
        tx,
        attemptId,
        attempt.assessment.passingScorePercent,
        questions
      )
      const gradedAt = new Date()
      await tx
        .update(assessmentAttempt)
        .set({
          status: "graded",
          scorePercent,
          passed,
          gradedAt,
        })
        .where(eq(assessmentAttempt.id, attemptId))
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSESSMENT_ATTEMPT_GRADED",
          resourceType: "assessment_attempt",
          resourceId: attemptId,
          newValues: { scorePercent, passed },
        },
        tx
      )
      return this.loadAttemptDetail(attemptId, {
        includeKeys: true,
        revealResults: true,
        tx,
      })
    })
  }

  async releaseAttempt(actorId: string, attemptId: string, conditions: SQL) {
    const attempt = await db.query.assessmentAttempt.findFirst({
      where: eq(assessmentAttempt.id, attemptId),
      with: { assessment: true },
    })
    if (!attempt) {
      apiError(HttpStatus.NOT_FOUND, "Attempt not found")
    }
    await this.assertCourseReadable(attempt.assessment.courseId, conditions)
    const courseRow = await db.query.course.findFirst({
      where: eq(course.id, attempt.assessment.courseId),
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
    await this.authz.assert(actorId, "update", an("Course", courseRow))
    if (attempt.status !== "graded") {
      apiError(
        HttpStatus.BAD_REQUEST,
        "Release only after the attempt is fully graded."
      )
    }

    let issuedCertificateId: string | null = null
    const detail = await db.transaction(async (tx) => {
      const releasedAt = new Date()
      await tx
        .update(assessmentAttempt)
        .set({ status: "released", releasedAt })
        .where(eq(assessmentAttempt.id, attemptId))
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "ASSESSMENT_RESULTS_RELEASED",
          resourceType: "assessment_attempt",
          resourceId: attemptId,
          newValues: {
            assessmentId: attempt.assessmentId,
            enrollmentId: attempt.enrollmentId,
          },
        },
        tx
      )
      const completion = await this.enrollments.evaluateCompletion(
        tx,
        actorId,
        attempt.enrollmentId
      )
      issuedCertificateId = completion.issuedCertificateId
      return this.loadAttemptDetail(attemptId, {
        includeKeys: true,
        revealResults: true,
        tx,
      })
    })
    try {
      const enrolled = await db.query.enrollment.findFirst({
        columns: { employeeId: true, courseId: true },
        where: eq(enrollment.id, attempt.enrollmentId),
      })
      if (enrolled) {
        await this.notifications.notifyAssessmentResultsReleased({
          employeeId: enrolled.employeeId,
          assessmentId: attempt.assessmentId,
          enrollmentId: attempt.enrollmentId,
          courseId: enrolled.courseId,
          assessmentTitle: attempt.assessment.title,
        })
      }
    } catch (error) {
      this.logger.warn(
        `Assessment results notification failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
    await this.enrollments.afterCertificateIssued(issuedCertificateId)
    return detail
  }

  async findAttemptInstructor(attemptId: string, conditions: SQL) {
    const attempt = await db.query.assessmentAttempt.findFirst({
      where: eq(assessmentAttempt.id, attemptId),
      with: { assessment: true },
    })
    if (!attempt) {
      apiError(HttpStatus.NOT_FOUND, "Attempt not found")
    }
    await this.assertCourseReadable(attempt.assessment.courseId, conditions)
    return this.loadAttemptDetail(attemptId, {
      includeKeys: true,
      revealResults: true,
    })
  }

  private async finalizeSubmit(
    tx: DatabaseTransaction,
    actorId: string,
    attemptId: string
  ) {
    const attempt = await tx.query.assessmentAttempt.findFirst({
      where: eq(assessmentAttempt.id, attemptId),
      with: { assessment: true },
    })
    if (attempt?.status !== "in_progress") {
      return
    }
    const questions = await this.loadQuestions(attempt.assessmentId, tx)
    const answers = await tx.query.assessmentAnswer.findMany({
      where: eq(assessmentAnswer.attemptId, attemptId),
    })
    const byQuestion = new Map(
      answers.map((answer) => [answer.questionId, answer] as const)
    )

    for (const question of questions) {
      let marksAwarded: number | null = null
      const answer = byQuestion.get(question.id)
      if (question.type === "multiple_choice") {
        marksAwarded =
          answer?.selectedOptionId &&
          answer.selectedOptionId === question.correctOptionId
            ? question.marks
            : 0
      } else if (question.type === "true_false") {
        marksAwarded =
          answer?.booleanAnswer != null &&
          answer.booleanAnswer === question.correctBoolean
            ? question.marks
            : 0
      }
      if (marksAwarded != null) {
        if (answer) {
          await tx
            .update(assessmentAnswer)
            .set({ marksAwarded })
            .where(eq(assessmentAnswer.id, answer.id))
        } else {
          await tx.insert(assessmentAnswer).values({
            id: crypto.randomUUID(),
            attemptId,
            questionId: question.id,
            marksAwarded,
          })
        }
      } else if (!answer) {
        await tx.insert(assessmentAnswer).values({
          id: crypto.randomUUID(),
          attemptId,
          questionId: question.id,
        })
      }
    }

    const hasSubjective = questions.some((question) =>
      isSubjective(question.type)
    )
    const submittedAt = new Date()
    if (hasSubjective) {
      await tx
        .update(assessmentAttempt)
        .set({
          status: "pending_manual_grading",
          submittedAt,
          scorePercent: null,
          passed: null,
        })
        .where(eq(assessmentAttempt.id, attemptId))
    } else {
      const { scorePercent, passed } = await this.computeScore(
        tx,
        attemptId,
        attempt.assessment.passingScorePercent,
        questions
      )
      await tx
        .update(assessmentAttempt)
        .set({
          status: "graded",
          submittedAt,
          gradedAt: submittedAt,
          scorePercent,
          passed,
        })
        .where(eq(assessmentAttempt.id, attemptId))
    }

    await this.audit?.record(
      {
        actorId,
        actorType: "USER",
        action: "ASSESSMENT_ATTEMPT_SUBMITTED",
        resourceType: "assessment_attempt",
        resourceId: attemptId,
        newValues: {
          status: hasSubjective ? "pending_manual_grading" : "graded",
        },
      },
      tx
    )
  }

  private async autoSubmitIfExpired(attemptId: string) {
    const attempt = await db.query.assessmentAttempt.findFirst({
      where: eq(assessmentAttempt.id, attemptId),
      with: { assessment: true },
    })
    if (attempt?.status !== "in_progress") return
    const now = Date.now()
    const timedOut =
      attempt.assessment.timeLimitSeconds != null &&
      now >=
        attempt.startedAt.getTime() + attempt.assessment.timeLimitSeconds * 1000
    const windowEnded =
      attempt.assessment.availableUntil != null &&
      now >= attempt.assessment.availableUntil.getTime()
    if (!timedOut && !windowEnded) return
    await db.transaction(async (tx) => {
      await this.finalizeSubmit(tx, "system", attemptId)
    })
  }

  private async computeScore(
    tx: DatabaseTransaction,
    attemptId: string,
    passingScorePercent: number,
    questions: LoadedQuestion[]
  ) {
    const answers = await tx.query.assessmentAnswer.findMany({
      where: eq(assessmentAnswer.attemptId, attemptId),
    })
    const totalMarks = questions.reduce(
      (sum, question) => sum + question.marks,
      0
    )
    const awarded = answers.reduce(
      (sum, answer) => sum + (answer.marksAwarded ?? 0),
      0
    )
    const scorePercent =
      totalMarks <= 0 ? 0 : Math.round((awarded / totalMarks) * 100)
    return {
      scorePercent,
      passed: scorePercent >= passingScorePercent,
    }
  }

  private async upsertAnswers(
    tx: DatabaseTransaction,
    attemptId: string,
    questions: LoadedQuestion[],
    answers: AttemptAnswersInput["answers"]
  ) {
    const byId = new Map(questions.map((question) => [question.id, question]))
    for (const answer of answers) {
      const question = byId.get(answer.questionId)
      if (!question) {
        apiError(HttpStatus.BAD_REQUEST, "Unknown question on this assessment.")
      }
      if (
        question.type === "multiple_choice" &&
        answer.selectedOptionId &&
        !question.options.some(
          (option) => option.id === answer.selectedOptionId
        )
      ) {
        apiError(HttpStatus.BAD_REQUEST, "Selected option is not valid.")
      }
      const existing = await tx.query.assessmentAnswer.findFirst({
        where: and(
          eq(assessmentAnswer.attemptId, attemptId),
          eq(assessmentAnswer.questionId, answer.questionId)
        ),
      })
      const values = {
        selectedOptionId:
          question.type === "multiple_choice"
            ? (answer.selectedOptionId ?? null)
            : null,
        booleanAnswer:
          question.type === "true_false"
            ? (answer.booleanAnswer ?? null)
            : null,
        textAnswer: isSubjective(question.type)
          ? (answer.textAnswer ?? null)
          : null,
      }
      if (existing) {
        await tx
          .update(assessmentAnswer)
          .set(values)
          .where(eq(assessmentAnswer.id, existing.id))
      } else {
        await tx.insert(assessmentAnswer).values({
          id: crypto.randomUUID(),
          attemptId,
          questionId: answer.questionId,
          ...values,
        })
      }
    }
  }

  private async insertQuestions(
    tx: DatabaseTransaction,
    assessmentId: string,
    questions: QuestionInput[]
  ) {
    for (const [index, question] of questions.entries()) {
      const questionId = crypto.randomUUID()
      const optionIds: string[] = []
      if (question.type === "multiple_choice") {
        for (const _option of question.options ?? []) {
          optionIds.push(crypto.randomUUID())
        }
      }
      const correctOptionId =
        question.type === "multiple_choice" &&
        question.correctOptionIndex != null
          ? (optionIds[question.correctOptionIndex] ?? null)
          : null
      await tx.insert(assessmentQuestion).values({
        id: questionId,
        assessmentId,
        type: question.type,
        prompt: question.prompt,
        position: index + 1,
        marks: question.marks,
        correctOptionId,
        correctBoolean:
          question.type === "true_false"
            ? (question.correctBoolean ?? null)
            : null,
      })
      if (question.type === "multiple_choice") {
        for (const [optionIndex, option] of (
          question.options ?? []
        ).entries()) {
          await tx.insert(assessmentQuestionOption).values({
            id: optionIds[optionIndex]!,
            questionId,
            label: option.label,
            position: optionIndex + 1,
          })
        }
      }
    }
  }

  private async loadAssessment(
    id: string,
    tx: DatabaseTransaction | typeof db = db
  ) {
    const row = await tx.query.assessment.findFirst({
      where: eq(assessment.id, id),
      with: {
        questions: {
          orderBy: (table, { asc: ascOp }) => [ascOp(table.position)],
          with: {
            options: {
              orderBy: (table, { asc: ascOp }) => [ascOp(table.position)],
            },
          },
        },
      },
    })
    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Assessment not found")
    }
    return row
  }

  private async loadQuestions(
    assessmentId: string,
    tx: DatabaseTransaction | typeof db = db
  ): Promise<LoadedQuestion[]> {
    const rows = await tx.query.assessmentQuestion.findMany({
      where: eq(assessmentQuestion.assessmentId, assessmentId),
      orderBy: [asc(assessmentQuestion.position)],
      with: {
        options: {
          orderBy: (table, { asc: ascOp }) => [ascOp(table.position)],
        },
      },
    })
    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      prompt: row.prompt,
      position: row.position,
      marks: row.marks,
      correctOptionId: row.correctOptionId,
      correctBoolean: row.correctBoolean,
      options: row.options,
    }))
  }

  private serializeAssessment(
    row: Awaited<ReturnType<AssessmentsService["loadAssessment"]>>,
    options: { includeKeys: boolean }
  ) {
    return {
      id: row.id,
      courseId: row.courseId,
      lessonId: row.lessonId,
      title: row.title,
      passingScorePercent: row.passingScorePercent,
      maxAttempts: row.maxAttempts,
      timeLimitSeconds: row.timeLimitSeconds,
      availableFrom: row.availableFrom,
      availableUntil: row.availableUntil,
      requiredForCompletion: row.requiredForCompletion,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      questions: row.questions.map((question) =>
        serializeQuestion(
          {
            id: question.id,
            type: question.type,
            prompt: question.prompt,
            position: question.position,
            marks: question.marks,
            correctOptionId: question.correctOptionId,
            correctBoolean: question.correctBoolean,
            options: question.options,
          },
          options
        )
      ),
    }
  }

  private serializeAttemptSummary(
    attempt: {
      id: string
      status: string
      scorePercent: number | null
      passed: boolean | null
      startedAt: Date
      submittedAt: Date | null
      gradedAt: Date | null
      releasedAt: Date | null
    },
    options: { revealScore: boolean }
  ) {
    const released = attempt.status === "released"
    return {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      gradedAt: attempt.gradedAt,
      releasedAt: attempt.releasedAt,
      scorePercent:
        options.revealScore && released ? attempt.scorePercent : null,
      passed: options.revealScore && released ? attempt.passed : null,
    }
  }

  private async loadAttemptDetail(
    attemptId: string,
    options: {
      includeKeys: boolean
      revealResults: boolean
      tx?: DatabaseTransaction | typeof db
    }
  ) {
    const client = options.tx ?? db
    const attempt = await client.query.assessmentAttempt.findFirst({
      where: eq(assessmentAttempt.id, attemptId),
      with: {
        assessment: {
          with: {
            questions: {
              orderBy: (table, { asc: ascOp }) => [ascOp(table.position)],
              with: {
                options: {
                  orderBy: (table, { asc: ascOp }) => [ascOp(table.position)],
                },
              },
            },
          },
        },
        answers: true,
      },
    })
    if (!attempt) {
      apiError(HttpStatus.NOT_FOUND, "Attempt not found")
    }
    const reveal = options.revealResults || attempt.status === "released"
    const answersByQuestion = new Map(
      attempt.answers.map((answer) => [answer.questionId, answer] as const)
    )
    return {
      id: attempt.id,
      assessmentId: attempt.assessmentId,
      enrollmentId: attempt.enrollmentId,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      gradedAt: attempt.gradedAt,
      releasedAt: attempt.releasedAt,
      scorePercent: reveal ? attempt.scorePercent : null,
      passed: reveal ? attempt.passed : null,
      assessment: this.serializeAssessment(attempt.assessment, {
        includeKeys: options.includeKeys || attempt.status === "released",
      }),
      answers: attempt.assessment.questions.map((question) => {
        const answer = answersByQuestion.get(question.id)
        return {
          questionId: question.id,
          selectedOptionId: answer?.selectedOptionId ?? null,
          booleanAnswer: answer?.booleanAnswer ?? null,
          textAnswer: answer?.textAnswer ?? null,
          marksAwarded: reveal ? (answer?.marksAwarded ?? null) : null,
          feedback: reveal ? (answer?.feedback ?? null) : null,
        }
      }),
    }
  }

  /**
   * Learner write paths bind the actor's own enrollment. Managers hold coarse
   * Enrollment update for approve/reject; without employeeId they would match
   * any enrollment via `@Conditions() → true`.
   */
  private async requireActiveEnrollment(
    actorId: string,
    courseId: string,
    conditions: SQL
  ) {
    const enrollmentRow = await db.query.enrollment.findFirst({
      where: and(
        conditions,
        eq(enrollment.employeeId, actorId),
        eq(enrollment.courseId, courseId),
        eq(enrollment.status, "active")
      ),
    })
    if (!enrollmentRow) {
      apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
    }
    return enrollmentRow
  }

  private async requireOwnContentEnrollment(
    actorId: string,
    courseId: string,
    conditions: SQL
  ) {
    const enrollmentRow =
      (await db.query.enrollment.findFirst({
        where: and(
          conditions,
          eq(enrollment.employeeId, actorId),
          eq(enrollment.courseId, courseId),
          eq(enrollment.status, "active")
        ),
      })) ??
      (await db.query.enrollment.findFirst({
        where: and(
          conditions,
          eq(enrollment.employeeId, actorId),
          eq(enrollment.courseId, courseId),
          eq(enrollment.status, "completed")
        ),
      }))
    if (!enrollmentRow) {
      apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
    }
    return enrollmentRow
  }

  /** Ensures the attempt belongs to an enrollment the actor may update. */
  private async requireOwnAttempt(
    actorId: string,
    attemptId: string,
    conditions: SQL
  ) {
    const attempt = await db.query.assessmentAttempt.findFirst({
      where: eq(assessmentAttempt.id, attemptId),
      with: { enrollment: true },
    })
    if (!attempt) {
      apiError(HttpStatus.NOT_FOUND, "Attempt not found")
    }
    const scoped = await db.query.enrollment.findFirst({
      where: and(
        conditions,
        eq(enrollment.employeeId, actorId),
        eq(enrollment.id, attempt.enrollmentId)
      ),
    })
    if (!scoped) {
      apiError(HttpStatus.FORBIDDEN, "You cannot update this attempt.")
    }
    await this.authz.assert(actorId, "update", an("Enrollment", scoped))
    return attempt
  }

  private async requireOwnInProgressAttempt(
    actorId: string,
    attemptId: string,
    conditions: SQL
  ) {
    const attempt = await this.requireOwnAttempt(actorId, attemptId, conditions)
    if (attempt.status !== "in_progress") {
      apiError(HttpStatus.BAD_REQUEST, "This attempt is no longer in progress.")
    }
    return attempt
  }

  private assertWithinWindow(row: {
    availableFrom: Date | null
    availableUntil: Date | null
  }) {
    const now = Date.now()
    if (row.availableFrom && now < row.availableFrom.getTime()) {
      apiError(HttpStatus.BAD_REQUEST, "This assessment is not available yet.")
    }
    if (row.availableUntil && now > row.availableUntil.getTime()) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This assessment is no longer available."
      )
    }
  }

  private async assertCourseReadable(courseId: string, conditions: SQL) {
    const courseRow = await db.query.course.findFirst({
      where: and(conditions, eq(course.id, courseId)),
      columns: { id: true },
    })
    if (!courseRow) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }
  }

  private async assertLessonOnCourse(
    lessonId: string | null | undefined,
    courseId: string
  ) {
    if (!lessonId) return
    const lessonRow = await db.query.lesson.findFirst({
      where: eq(lesson.id, lessonId),
      with: { module: { columns: { courseId: true } } },
    })
    if (!lessonRow || lessonRow.module.courseId !== courseId) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "Lesson must belong to the same course as the assessment."
      )
    }
  }

  private async countAttempts(assessmentId: string) {
    const [row] = await db
      .select({ value: count() })
      .from(assessmentAttempt)
      .where(eq(assessmentAttempt.assessmentId, assessmentId))
    return row?.value ?? 0
  }
}
