import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import {
  EnrollmentsController,
  LearningController,
} from "./enrollments.controller.js"
import { EnrollmentsService } from "./enrollments.service.js"

@Module({
  imports: [AuthzModule],
  controllers: [EnrollmentsController, LearningController],
  providers: [EnrollmentsService],
  exports: [EnrollmentsService],
})
export class EnrollmentsModule {}

