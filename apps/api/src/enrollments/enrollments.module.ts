import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { CertificatesModule } from "../certificates/certificates.module.js"
import { NotificationsModule } from "../notifications/notifications.module.js"
import {
  EnrollmentsController,
  LearningController,
} from "./enrollments.controller.js"
import { EnrollmentsService } from "./enrollments.service.js"

@Module({
  imports: [AuthzModule, CertificatesModule, NotificationsModule],
  controllers: [EnrollmentsController, LearningController],
  providers: [EnrollmentsService],
  exports: [EnrollmentsService],
})
export class EnrollmentsModule {}
