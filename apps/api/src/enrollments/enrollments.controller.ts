import { Conditions, UsePermision } from "@et/authz"
import {
  type EnrollmentInput,
  type EnrollmentListQuery,
  enrollmentInputSchema,
  enrollmentListQuerySchema,
  type LearningEnrollmentInput,
  learningEnrollmentInputSchema,
  type PageQuery,
  pageQuerySchema,
  type VideoProgressInput,
  videoProgressInputSchema,
} from "@et/contracts"
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { SQL } from "drizzle-orm"
import { EnrollmentsService } from "./enrollments.service.js"

@Controller("enrollments")
export class EnrollmentsController {
  constructor(
    @Inject(EnrollmentsService)
    private readonly enrollments: EnrollmentsService
  ) {}

  @Get()
  @UsePermision("read", "Enrollment")
  page(
    @Session() session: UserSession,
    @Query({ schema: enrollmentListQuerySchema }) query: EnrollmentListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.enrollments.page(session.user.id, query, conditions)
  }

  @Post()
  @UsePermision("create", "Enrollment")
  create(
    @Session() session: UserSession,
    @Body({ schema: enrollmentInputSchema }) body: EnrollmentInput
  ) {
    return this.enrollments.create(session.user.id, body)
  }

  @Post(":id/approve")
  @UsePermision("update", "Enrollment")
  approve(@Session() session: UserSession, @Param("id") id: string) {
    return this.enrollments.approve(session.user.id, id)
  }

  @Post(":id/reject")
  @UsePermision("update", "Enrollment")
  reject(@Session() session: UserSession, @Param("id") id: string) {
    return this.enrollments.reject(session.user.id, id)
  }
}

@Controller("learning")
export class LearningController {
  constructor(
    @Inject(EnrollmentsService)
    private readonly enrollments: EnrollmentsService
  ) {}

  @Get("catalog")
  @UsePermision("read", "Course")
  catalog(
    @Session() session: UserSession,
    @Query({ schema: pageQuerySchema }) query: PageQuery,
    @Conditions() conditions: SQL
  ) {
    return this.enrollments.catalog(session.user.id, query, conditions)
  }

  @Post("enrollments")
  @UsePermision("create", "Enrollment")
  selfEnroll(
    @Session() session: UserSession,
    @Body({ schema: learningEnrollmentInputSchema }) body: LearningEnrollmentInput
  ) {
    return this.enrollments.selfEnroll(session.user.id, body)
  }

  @Get("my-courses")
  @UsePermision("read", "Enrollment")
  myCourses(
    @Session() session: UserSession,
    @Conditions() conditions: SQL
  ) {
    return this.enrollments.myCourses(session.user.id, conditions)
  }

  @Get("courses/:courseId")
  @UsePermision("read", "Enrollment")
  learnerCourse(
    @Session() session: UserSession,
    @Param("courseId") courseId: string,
    @Conditions() conditions: SQL
  ) {
    return this.enrollments.learnerCourse(
      session.user.id,
      courseId,
      conditions
    )
  }

  @Post("lessons/:lessonId/complete")
  @UsePermision("update", "Enrollment")
  completeLesson(
    @Session() session: UserSession,
    @Param("lessonId") lessonId: string,
    @Conditions() conditions: SQL
  ) {
    return this.enrollments.completeLesson(
      session.user.id,
      lessonId,
      conditions
    )
  }

  @Post("lessons/:lessonId/video-progress")
  @UsePermision("update", "Enrollment")
  videoProgress(
    @Session() session: UserSession,
    @Param("lessonId") lessonId: string,
    @Body({ schema: videoProgressInputSchema }) body: VideoProgressInput,
    @Conditions() conditions: SQL
  ) {
    return this.enrollments.recordVideoProgress(
      session.user.id,
      lessonId,
      body,
      conditions
    )
  }
}
