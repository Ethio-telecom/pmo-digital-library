import { Conditions, UsePermision } from "@et/authz"
import {
  type EnrollmentInput,
  type EnrollmentListQuery,
  enrollmentInputSchema,
  enrollmentListQuerySchema,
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
    @Query({ schema: enrollmentListQuerySchema }) query: EnrollmentListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.enrollments.page(query, conditions)
  }

  @Post()
  @UsePermision("create", "Enrollment")
  create(
    @Session() session: UserSession,
    @Body({ schema: enrollmentInputSchema }) body: EnrollmentInput
  ) {
    return this.enrollments.create(session.user.id, body)
  }
}

@Controller("learning")
export class LearningController {
  constructor(
    @Inject(EnrollmentsService)
    private readonly enrollments: EnrollmentsService
  ) {}

  @Get("my-courses")
  @UsePermision("read", "Enrollment")
  myCourses(@Conditions() conditions: SQL) {
    return this.enrollments.myCourses(conditions)
  }

  @Get("courses/:courseId")
  @UsePermision("read", "Enrollment")
  learnerCourse(
    @Param("courseId") courseId: string,
    @Conditions() conditions: SQL
  ) {
    return this.enrollments.learnerCourse(courseId, conditions)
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
