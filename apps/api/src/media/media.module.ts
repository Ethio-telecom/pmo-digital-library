import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { DevObjectsController } from "./dev-objects.controller.js"
import {
  LearningMediaController,
  LessonMediaController,
  ResourcesController,
} from "./media.controller.js"
import { MediaService } from "./media.service.js"
import { StorageModule } from "./storage.module.js"

@Module({
  imports: [AuthzModule, StorageModule],
  controllers: [
    LessonMediaController,
    ResourcesController,
    LearningMediaController,
    DevObjectsController,
  ],
  providers: [MediaService],
})
export class MediaModule {}
