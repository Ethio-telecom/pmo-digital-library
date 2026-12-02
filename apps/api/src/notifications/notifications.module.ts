import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { AssignmentReminderService } from "./assignment-reminder.service.js"
import { NotificationDispatcher } from "./notification-dispatcher.service.js"
import { NotificationStreamService } from "./notification-stream.service.js"
import { NotificationsController } from "./notifications.controller.js"
import { NotificationsService } from "./notifications.service.js"
import { OrganizationSettingsController } from "./organization-settings.controller.js"
import { OrganizationSettingsService } from "./organization-settings.service.js"

@Module({
  imports: [AuthzModule],
  controllers: [NotificationsController, OrganizationSettingsController],
  providers: [
    NotificationStreamService,
    NotificationsService,
    NotificationDispatcher,
    OrganizationSettingsService,
    AssignmentReminderService,
  ],
  exports: [
    NotificationsService,
    NotificationDispatcher,
    OrganizationSettingsService,
    AssignmentReminderService,
  ],
})
export class NotificationsModule {}
