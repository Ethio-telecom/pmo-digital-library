import { Conditions, UsePermision } from "@et/authz"
import {
  type AssessmentInput,
  type AssessmentUpdateInput,
  type AttemptAnswersInput,
  type GradeAttemptInput,
  assessmentInputSchema,
  assessmentUpdateInputSchema,
  attemptAnswersInputSchema,
  gradeAttemptInputSchema,
} from "@et/contracts"
import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { SQL } from "drizzle-orm"
import { AssessmentsService } from "./assessments.service.js"

@Controller("courses/:courseId/assessments")
export class CourseAssessmentsController {
  constructor(
    @Inject(AssessmentsService)
    private readonly assessments: AssessmentsService
  ) {}

  @Get()
  @UsePermision("update", "Course")
  list(
    @Param("courseId") courseId: string,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.listForCourse(courseId, conditions)
  }

  @Post()
  @UsePermision("update", "Course")
  create(
    @Session() session: UserSession,
    @Param("courseId") courseId: string,
    @Body({ schema: assessmentInputSchema }) body: AssessmentInput
  ) {
    return this.assessments.create(session.user.id, courseId, body)
  }
}

@Controller("assessments/attempts")
export class AssessmentAttemptsController {
  constructor(
    @Inject(AssessmentsService)
    private readonly assessments: AssessmentsService
  ) {}

  @Get(":attemptId")
  @UsePermision("update", "Course")
  findAttempt(
    @Param("attemptId") attemptId: string,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.findAttemptInstructor(attemptId, conditions)
  }

  @Post(":attemptId/grade")
  @UsePermision("update", "Course")
  grade(
    @Session() session: UserSession,
    @Param("attemptId") attemptId: string,
    @Body({ schema: gradeAttemptInputSchema }) body: GradeAttemptInput,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.gradeAttempt(
      session.user.id,
      attemptId,
      body,
      conditions
    )
  }

  @Post(":attemptId/release")
  @UsePermision("update", "Course")
  release(
    @Session() session: UserSession,
    @Param("attemptId") attemptId: string,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.releaseAttempt(
      session.user.id,
      attemptId,
      conditions
    )
  }
}

@Controller("assessments")
export class AssessmentsController {
  constructor(
    @Inject(AssessmentsService)
    private readonly assessments: AssessmentsService
  ) {}

  @Get(":id/attempts")
  @UsePermision("update", "Course")
  listAttempts(@Param("id") id: string, @Conditions() conditions: SQL) {
    return this.assessments.listAttempts(id, conditions)
  }

  @Get(":id")
  @UsePermision("update", "Course")
  findOne(@Param("id") id: string, @Conditions() conditions: SQL) {
    return this.assessments.findOneInstructor(id, conditions)
  }

  @Patch(":id")
  @UsePermision("update", "Course")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: assessmentUpdateInputSchema }) body: AssessmentUpdateInput,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.update(session.user.id, id, body, conditions)
  }

  @Delete(":id")
  @UsePermision("update", "Course")
  remove(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.remove(session.user.id, id, conditions)
  }
}

@Controller("learning")
export class LearningAssessmentsController {
  constructor(
    @Inject(AssessmentsService)
    private readonly assessments: AssessmentsService
  ) {}

  @Get("assessments/:id")
  @UsePermision("read", "Enrollment")
  learnerView(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.learnerView(session.user.id, id, conditions)
  }

  @Post("assessments/:id/attempts")
  @UsePermision("update", "Enrollment")
  startAttempt(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.startAttempt(session.user.id, id, conditions)
  }

  @Patch("attempts/:id/answers")
  @UsePermision("update", "Enrollment")
  saveAnswers(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: attemptAnswersInputSchema }) body: AttemptAnswersInput,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.saveAnswers(session.user.id, id, body, conditions)
  }

  @Post("attempts/:id/submit")
  @UsePermision("update", "Enrollment")
  submit(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.assessments.submitAttempt(session.user.id, id, conditions)
  }
}
