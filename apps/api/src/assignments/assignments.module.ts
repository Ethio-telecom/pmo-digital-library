import { forwardRef, Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { EnrollmentsModule } from "../enrollments/enrollments.module.js"
import {
  AssignmentsController,
  CourseAssignmentsController,
  LearningAssignmentsController,
} from "./assignments.controller.js"
import { AssignmentsService } from "./assignments.service.js"

@Module({
  imports: [AuthzModule, forwardRef(() => EnrollmentsModule)],
  controllers: [
    CourseAssignmentsController,
    AssignmentsController,
    LearningAssignmentsController,
  ],
  providers: [AssignmentsService],
  exports: [AssignmentsService],
})
export class AssignmentsModule {}
