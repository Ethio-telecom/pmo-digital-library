import { Conditions, UsePermision } from "@et/authz"
import {
  type MediaUploadUrlInput,
  mediaUploadUrlInputSchema,
  type ResourceCreateInput,
  type ResourceUpdateInput,
  resourceCreateInputSchema,
  resourceUpdateInputSchema,
} from "@et/contracts"
import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { SQL } from "drizzle-orm"
import { MediaService } from "./media.service.js"

/** Authoring: obtain an upload URL and attach a resource to a lesson. */
@Controller("lessons")
export class LessonMediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  @Post(":lessonId/media/upload-url")
  @UsePermision("update", "Course")
  uploadUrl(
    @Session() session: UserSession,
    @Param("lessonId") lessonId: string,
    @Body({ schema: mediaUploadUrlInputSchema }) body: MediaUploadUrlInput,
    @Conditions() conditions: SQL
  ) {
    return this.media.uploadUrl(session.user.id, lessonId, body, conditions)
  }

  @Post(":lessonId/resources")
  @UsePermision("update", "Course")
  createResource(
    @Session() session: UserSession,
    @Param("lessonId") lessonId: string,
    @Body({ schema: resourceCreateInputSchema }) body: ResourceCreateInput,
    @Conditions() conditions: SQL
  ) {
    return this.media.createResource(
      session.user.id,
      lessonId,
      body,
      conditions
    )
  }
}

/** Authoring: rename/toggle/remove an already-attached resource. */
@Controller("resources")
export class ResourcesController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  @Patch(":id")
  @UsePermision("update", "Course")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: resourceUpdateInputSchema }) body: ResourceUpdateInput,
    @Conditions() conditions: SQL
  ) {
    return this.media.updateResource(session.user.id, id, body, conditions)
  }

  @Delete(":id")
  @UsePermision("update", "Course")
  remove(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.media.removeResource(session.user.id, id, conditions)
  }
}

/** Learner: read a lesson's media and get a fresh signed URL for a resource. */
@Controller("learning")
export class LearningMediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  @Get("lessons/:lessonId/media")
  @UsePermision("read", "Enrollment")
  lessonMedia(
    @Param("lessonId") lessonId: string,
    @Conditions() conditions: SQL
  ) {
    return this.media.learnerLessonMedia(lessonId, conditions)
  }

  @Get("resources/:id/url")
  @UsePermision("read", "Enrollment")
  resourceUrl(@Param("id") id: string, @Conditions() conditions: SQL) {
    return this.media.resourceUrl(id, conditions)
  }
}
