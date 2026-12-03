import { closeDb } from "@et/db"
import {
  BadRequestException,
  Injectable,
  Module,
  type OnApplicationShutdown,
  StandardSchemaValidationPipe,
} from "@nestjs/common"
import { APP_FILTER, APP_PIPE } from "@nestjs/core"
import { AuthModule } from "@thallesp/nestjs-better-auth"
import { AssessmentsModule } from "./assessments/assessments.module.js"
import { AssignmentsModule } from "./assignments/assignments.module.js"
import { AuditModule } from "./audit/audit.module.js"
import { auth } from "./auth.js"
import { AuthzModule } from "./authz/authz.module.js"
import { CertificatesModule } from "./certificates/certificates.module.js"
import { CoursesModule } from "./courses/courses.module.js"
import { DashboardModule } from "./dashboard/dashboard.module.js"
import { DepartmentsModule } from "./departments/departments.module.js"
import { EmployeesModule } from "./employees/employees.module.js"
import { EnrollmentsModule } from "./enrollments/enrollments.module.js"
import { HealthController } from "./health.controller.js"
import { ApiExceptionFilter } from "./http/api-exception.filter.js"
import { RateLimitModule } from "./http/rate-limit.module.js"
import { LibraryModule } from "./library/library.module.js"
import { MailModule } from "./mail/mail.module.js"
import { MediaModule } from "./media/media.module.js"
import { NotificationsModule } from "./notifications/notifications.module.js"
import { PinoLoggerModule } from "./observability/logging/logger.module.js"
import { RequestLoggingModule } from "./observability/logging/request-logging.module.js"
import { ObservabilityModule } from "./observability/observability.module.js"
import { PermissionsModule } from "./permissions/permissions.module.js"
import { RolesModule } from "./roles/roles.module.js"
import { SectionsModule } from "./sections/sections.module.js"
import { UsersModule } from "./users/users.module.js"

@Injectable()
class DatabaseShutdown implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await closeDb()
  }
}

@Module({
  imports: [
    PinoLoggerModule,
    AuthModule.forRoot({
      auth,
      middleware: (request, _response, next) => {
        // Better Auth reads this header for its rate limiter. Replace any
        // client-supplied value with Express's resolved client address.
        request.headers["x-forwarded-for"] =
          request.ip ?? request.socket.remoteAddress ?? ""
        next()
      },
    }),
    RateLimitModule,
    RequestLoggingModule,
    ObservabilityModule,
    AuthzModule,
    MailModule,
    NotificationsModule,
    DashboardModule,
    DepartmentsModule,
    SectionsModule,
    EmployeesModule,
    CoursesModule,
    EnrollmentsModule,
    AssessmentsModule,
    AssignmentsModule,
    CertificatesModule,
    MediaModule,
    LibraryModule,
    RolesModule,
    PermissionsModule,
    UsersModule,
    AuditModule,
  ],
  controllers: [HealthController],
  providers: [
    DatabaseShutdown,
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
    {
      provide: APP_PIPE,
      useValue: new StandardSchemaValidationPipe({
        transform: true,
        exceptionFactory: (issues) =>
          new BadRequestException({
            error: issues[0]?.message ?? "Invalid request",
          }),
      }),
    },
  ],
})
export class AppModule {}
