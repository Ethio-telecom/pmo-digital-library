import { Conditions, UsePermision } from "@et/authz"
import {
  type AssignmentInput,
  type AssignmentSubmissionInput,
  type AssignmentSubmissionUploadUrlInput,
  type AssignmentUpdateInput,
  type GradeAssignmentSubmissionInput,
  assignmentInputSchema,
  assignmentSubmissionInputSchema,
  assignmentSubmissionUploadUrlInputSchema,
  assignmentUpdateInputSchema,
  gradeAssignmentSubmissionInputSchema,
} from "@et/contracts"
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { SQL } from "drizzle-orm"
import { AssignmentsService } from "./assignments.service.js"

@Controller("courses/:courseId/assignments")
export class CourseAssignmentsController {
  constructor(
    @Inject(AssignmentsService)
    private readonly assignments: AssignmentsService
  ) {}

  @Get()
  @UsePermision("update", "Course")
  list(
    @Param("courseId") courseId: string,
    @Conditions() conditions: SQL
  ) {
    return this.assignments.listForCourse(courseId, conditions)
  }

  @Post()
  @UsePermision("update", "Course")
  create(
    @Session() session: UserSession,
    @Param("courseId") courseId: string,
    @Body({ schema: assignmentInputSchema }) body: AssignmentInput
  ) {
    return this.assignments.create(session.user.id, courseId, body)
  }
}

@Controller("assignments")
export class AssignmentsController {
  constructor(
    @Inject(AssignmentsService)
    private readonly assignments: AssignmentsService
  ) {}

  @Get(":id/submissions")
  @UsePermision("update", "Course")
  listSubmissions(
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.assignments.listSubmissions(id, conditions)
  }

  @Get(":id")
  @UsePermision("update", "Course")
  findOne(@Param("id") id: string, @Conditions() conditions: SQL) {
    return this.assignments.findOneInstructor(id, conditions)
  }

  @Patch(":id")
  @UsePermision("update", "Course")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: assignmentUpdateInputSchema }) body: AssignmentUpdateInput,
    @Conditions() conditions: SQL
  ) {
    return this.assignments.update(session.user.id, id, body, conditions)
  }

  @Get(":id/submissions/:submissionId/file-url")
  @UsePermision("update", "Course")
  submissionFileUrl(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Param("submissionId") submissionId: string,
    @Conditions() conditions: SQL
  ) {
    return this.assignments.instructorSubmissionFileUrl(
      session.user.id,
      id,
      submissionId,
      conditions
    )
  }

  @Post(":id/submissions/:submissionId/grade")
  @UsePermision("update", "Course")
  grade(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Param("submissionId") submissionId: string,
    @Body({ schema: gradeAssignmentSubmissionInputSchema })
    body: GradeAssignmentSubmissionInput,
    @Conditions() conditions: SQL
  ) {
    return this.assignments.gradeSubmission(
      session.user.id,
      id,
      submissionId,
      body,
      conditions
    )
  }
}

@Controller("learning")
export class LearningAssignmentsController {
  constructor(
    @Inject(AssignmentsService)
    private readonly assignments: AssignmentsService
  ) {}

  @Get("assignments/:id")
  @UsePermision("read", "Enrollment")
  learnerView(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.assignments.learnerView(session.user.id, id, conditions)
  }

  @Get("assignments/:id/submission/file-url")
  @UsePermision("read", "Enrollment")
  learnerFileUrl(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.assignments.learnerSubmissionFileUrl(
      session.user.id,
      id,
      conditions
    )
  }

  @Post("assignments/:id/submission/upload-url")
  @UsePermision("update", "Enrollment")
  uploadUrl(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: assignmentSubmissionUploadUrlInputSchema })
    body: AssignmentSubmissionUploadUrlInput,
    @Conditions() conditions: SQL
  ) {
    return this.assignments.uploadUrl(session.user.id, id, body, conditions)
  }

  @Put("assignments/:id/submission")
  @UsePermision("update", "Enrollment")
  upsertSubmission(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: assignmentSubmissionInputSchema })
    body: AssignmentSubmissionInput,
    @Conditions() conditions: SQL
  ) {
    return this.assignments.upsertSubmission(
      session.user.id,
      id,
      body,
      conditions
    )
  }
}
