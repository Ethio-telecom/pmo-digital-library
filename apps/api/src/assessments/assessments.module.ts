import { forwardRef, Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { EnrollmentsModule } from "../enrollments/enrollments.module.js"
import { NotificationsModule } from "../notifications/notifications.module.js"
import {
  AssessmentAttemptsController,
  AssessmentsController,
  CourseAssessmentsController,
  LearningAssessmentsController,
} from "./assessments.controller.js"
import { AssessmentsService } from "./assessments.service.js"

@Module({
  imports: [
    AuthzModule,
    NotificationsModule,
    forwardRef(() => EnrollmentsModule),
  ],
  controllers: [
    CourseAssessmentsController,
    AssessmentAttemptsController,
    AssessmentsController,
    LearningAssessmentsController,
  ],
  providers: [AssessmentsService],
  exports: [AssessmentsService],
})
export class AssessmentsModule {}
