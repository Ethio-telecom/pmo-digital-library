import { AuthzService, an } from "@et/authz"
import {
  CAPTION_MAX_BYTES,
  type CaptionCreateInput,
  type CaptionUploadUrlInput,
  isAllowedVideoMime,
  MEDIA_MAX_BYTES,
  type MediaKind,
  type MediaUploadUrlInput,
  mediaKindForMime,
  type RenditionCreateInput,
  type RenditionUploadUrlInput,
  type ResourceCreateInput,
  type ResourceUpdateInput,
  VIDEO_MAX_BYTES,
  type VideoCreateInput,
} from "@et/contracts"
import {
  assignmentSubmission,
  course,
  courseModule,
  courseResource,
  db,
  type Database,
  type DatabaseTransaction,
  enrollment,
  lesson,
  lessonVideo,
  lessonVideoCaption,
  lessonVideoRendition,
  libraryDocumentVersion,
  organizationStorage,
  storagePendingUpload,
  videoProgress,
} from "@et/db"
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
import { and, count, eq, type SQL, sql } from "drizzle-orm"
import { type AuditRecorder, InjectAudit } from "../common/audit.port.js"
import { env } from "../env.js"
import { apiError } from "../http/api-error.js"
import { STORAGE, type StoragePort } from "./storage.js"

const DEFAULT_ORG_ID = "default"

type ResourceRow = {
  id: string
  lessonId: string
  kind: MediaKind
  title: string
  mimeType: string
  sizeBytes: number
  downloadAllowed: boolean
  createdAt: Date
}

function serializeResource(row: ResourceRow) {
  return {
    id: row.id,
    lessonId: row.lessonId,
    kind: row.kind,
    title: row.title,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    downloadAllowed: row.downloadAllowed,
    createdAt: row.createdAt,
  }
}

type VideoRow = {
  id: string
  lessonId: string
  mimeType: string
  sizeBytes: number
  durationSeconds: number | null
  completionThresholdPercent: number
  createdAt: Date
}

function serializeVideo(row: VideoRow) {
  return {
    id: row.id,
    lessonId: row.lessonId,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    durationSeconds: row.durationSeconds,
    completionThresholdPercent: row.completionThresholdPercent,
    createdAt: row.createdAt,
  }
}

/** Organization-wide stored bytes across media-bearing LMS records. */
export async function organizationUsageBytes(
  database: Database | DatabaseTransaction
) {
  const [row] = await database
    .select({
      value: sql<number>`(
        coalesce((select sum(${courseResource.sizeBytes}) from ${courseResource}), 0)
        + coalesce((select sum(${lessonVideo.sizeBytes}) from ${lessonVideo}), 0)
        + coalesce((select sum(${assignmentSubmission.sizeBytes}) from ${assignmentSubmission}), 0)
        + coalesce((select sum(${libraryDocumentVersion.sizeBytes}) from ${libraryDocumentVersion}), 0)
        + coalesce((select sum(${storagePendingUpload.sizeBytes}) from ${storagePendingUpload}), 0)
      )`,
    })
    .from(sql`(select 1) as one`)
  return Number(row?.value ?? 0)
}

/** Serialized organization storage check plus orphan reservation cleanup. */
export async function assertOrganizationQuota(
  database: Database | DatabaseTransaction,
  additionalBytes: number
) {
  await database.execute(sql`select pg_advisory_xact_lock(730216)`)
  await database
    .delete(storagePendingUpload)
    .where(sql`${storagePendingUpload.createdAt} < now() - interval '15 minutes'`)
  const [usage, [org]] = await Promise.all([
    organizationUsageBytes(database),
    database
      .select({ quotaBytes: organizationStorage.quotaBytes })
      .from(organizationStorage)
      .where(eq(organizationStorage.id, "default"))
      .limit(1),
  ])
  const quota = org?.quotaBytes ?? env.STORAGE_QUOTA_BYTES
  if (usage + additionalBytes > quota) {
    apiError(
      HttpStatus.BAD_REQUEST,
      "This upload would exceed the organization's storage quota."
    )
  }
}

@Injectable()
export class MediaService {
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(STORAGE) private readonly storage: StoragePort,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  /** Total stored bytes across resources, lesson videos, and assignment files. */
  private async usageBytes(): Promise<number> {
    return organizationUsageBytes(db)
  }

  private async reserveUpload(
    actorId: string,
    objectKey: string,
    sizeBytes: number,
    database: Database | DatabaseTransaction = db
  ) {
    await database
      .insert(storagePendingUpload)
      .values({ objectKey, sizeBytes, actorId })
      .onConflictDoUpdate({
        target: storagePendingUpload.objectKey,
        set: { sizeBytes, actorId },
      })
  }

  private async quotaBytes(): Promise<number> {
    const row = await db.query.organizationStorage.findFirst({
      columns: { quotaBytes: true },
      where: eq(organizationStorage.id, DEFAULT_ORG_ID),
    })
    return row?.quotaBytes ?? env.STORAGE_QUOTA_BYTES
  }

  private async assertQuota(additionalBytes: number) {
    await assertOrganizationQuota(db, additionalBytes)
  }

  /** Resolves lesson → module → course, asserting the actor may update the course. */
  private async courseForLesson(
    actorId: string,
    lessonId: string,
    conditions: SQL
  ): Promise<{ courseId: string; courseRow: typeof course.$inferSelect }> {
    const lessonRow = await db.query.lesson.findFirst({
      columns: { id: true, moduleId: true },
      where: eq(lesson.id, lessonId),
    })
    if (!lessonRow) apiError(HttpStatus.NOT_FOUND, "Lesson not found")

    const moduleRow = await db.query.courseModule.findFirst({
      columns: { courseId: true },
      where: eq(courseModule.id, lessonRow.moduleId),
    })
    if (!moduleRow) apiError(HttpStatus.NOT_FOUND, "Module not found")

    const [courseRow] = await db
      .select()
      .from(course)
      .where(and(conditions, eq(course.id, moduleRow.courseId)))
    if (!courseRow) apiError(HttpStatus.NOT_FOUND, "Course not found")

    await this.authz.assert(actorId, "update", an("Course", courseRow), ["id"])
    return { courseId: courseRow.id, courseRow }
  }

  /** Media may not be added/replaced/removed once the course has enrollments (BR-017). */
  private async assertMediaEditable(courseId: string) {
    const [row] = await db
      .select({ value: count() })
      .from(enrollment)
      .where(eq(enrollment.courseId, courseId))
    if ((row?.value ?? 0) > 0) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This course has enrollments, so its materials are locked. Archive the course instead of changing its media."
      )
    }
  }

  private validateResourceUpload(input: {
    kind: MediaKind
    contentType: string
    sizeBytes: number
  }) {
    const actualKind = mediaKindForMime(input.contentType)
    if (!actualKind) {
      apiError(HttpStatus.BAD_REQUEST, "This file type is not allowed.")
    }
    if (actualKind !== input.kind) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "The file type does not match the selected material kind."
      )
    }
    if (input.sizeBytes > MEDIA_MAX_BYTES) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This file exceeds the maximum allowed size."
      )
    }
  }

  private validateVideoUpload(input: {
    contentType: string
    sizeBytes: number
  }) {
    if (!isAllowedVideoMime(input.contentType)) {
      apiError(HttpStatus.BAD_REQUEST, "This video file type is not allowed.")
    }
    if (input.sizeBytes > VIDEO_MAX_BYTES) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This video exceeds the maximum allowed size."
      )
    }
  }

  private validateCaptionUpload(input: { sizeBytes: number }) {
    if (input.sizeBytes > CAPTION_MAX_BYTES) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This caption file exceeds the maximum allowed size."
      )
    }
  }

  async uploadUrl(
    actorId: string,
    lessonId: string,
    input: MediaUploadUrlInput,
    conditions: SQL
  ) {
    const { courseId } = await this.courseForLesson(
      actorId,
      lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)

    if (input.purpose === "video") {
      this.validateVideoUpload({
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
      })
      const objectKey = `videos/${actorId}/${crypto.randomUUID()}`
      let uploadUrl = ""
      await db.transaction(async (tx) => {
        await assertOrganizationQuota(tx, input.sizeBytes)
        await this.reserveUpload(actorId, objectKey, input.sizeBytes, tx)
        uploadUrl = await this.storage.presignPut(objectKey, {
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
        })
      })
      return {
        uploadUrl,
        objectKey,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      }
    }

    const kind = input.kind
    if (!kind) {
      apiError(HttpStatus.BAD_REQUEST, "A material kind is required.")
    }
    this.validateResourceUpload({
      kind,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    })

    const objectKey = `resources/${kind}/${actorId}/${crypto.randomUUID()}`
    let uploadUrl = ""
    await db.transaction(async (tx) => {
      await assertOrganizationQuota(tx, input.sizeBytes)
      await this.reserveUpload(actorId, objectKey, input.sizeBytes, tx)
      uploadUrl = await this.storage.presignPut(objectKey, {
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
      })
    })
    return {
      uploadUrl,
      objectKey,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    }
  }

  async createResource(
    actorId: string,
    lessonId: string,
    input: ResourceCreateInput,
    conditions: SQL
  ) {
    const { courseId } = await this.courseForLesson(
      actorId,
      lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)

    if (!input.objectKey.startsWith(`resources/${input.kind}/${actorId}/`)) {
      apiError(HttpStatus.BAD_REQUEST, "Invalid upload object key.")
    }
    const info = await this.storage.headObject(input.objectKey)
    if (!info) {
      apiError(HttpStatus.BAD_REQUEST, "The uploaded file could not be found.")
    }
    const mimeType = info.contentType ?? ""
    this.validateResourceUpload({
      kind: input.kind,
      contentType: mimeType,
      sizeBytes: info.sizeBytes ?? 0,
    })
    const [pending] = await db
      .select({ sizeBytes: storagePendingUpload.sizeBytes })
      .from(storagePendingUpload)
      .where(eq(storagePendingUpload.objectKey, input.objectKey))
      .limit(1)
    const size = info.sizeBytes ?? 0
    const delta = size - (pending?.sizeBytes ?? 0)
    if (delta > 0) await this.assertQuota(delta)

    return await db.transaction(async (tx) => {
      const duplicate = await tx.query.courseResource.findFirst({
        columns: { id: true },
        where: eq(courseResource.objectKey, input.objectKey),
      })
      if (duplicate) {
        apiError(HttpStatus.BAD_REQUEST, "This file is already attached.")
      }

      const [row] = await tx
        .insert(courseResource)
        .values({
          id: crypto.randomUUID(),
          lessonId,
          kind: input.kind,
          title: input.title,
          objectKey: input.objectKey,
          mimeType,
          sizeBytes: info.sizeBytes ?? 0,
          downloadAllowed: input.downloadAllowed,
          uploadedBy: actorId,
        })
        .returning()
      if (!row)
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save media")

      await tx
        .delete(storagePendingUpload)
        .where(eq(storagePendingUpload.objectKey, input.objectKey))

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "MEDIA_UPLOADED",
          resourceType: "course",
          resourceId: courseId,
          newValues: { resourceId: row.id, lessonId, kind: row.kind },
        },
        tx
      )
      return serializeResource(row)
    })
  }

  async updateResource(
    actorId: string,
    resourceId: string,
    input: ResourceUpdateInput,
    conditions: SQL
  ) {
    const resource = await this.loadResource(resourceId)
    const { courseId } = await this.courseForLesson(
      actorId,
      resource.lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)

    return await db.transaction(async (tx) => {
      const [row] = await tx
        .update(courseResource)
        .set({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.downloadAllowed !== undefined
            ? { downloadAllowed: input.downloadAllowed }
            : {}),
        })
        .where(eq(courseResource.id, resourceId))
        .returning()
      if (!row) apiError(HttpStatus.NOT_FOUND, "Material not found")

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "MEDIA_UPDATED",
          resourceType: "course",
          resourceId: courseId,
          newValues: { resourceId, ...input },
        },
        tx
      )
      return serializeResource(row)
    })
  }

  async removeResource(actorId: string, resourceId: string, conditions: SQL) {
    const resource = await this.loadResource(resourceId)
    const { courseId } = await this.courseForLesson(
      actorId,
      resource.lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)

    await db.transaction(async (tx) => {
      await tx.delete(courseResource).where(eq(courseResource.id, resourceId))
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "MEDIA_REMOVED",
          resourceType: "course",
          resourceId: courseId,
          oldValues: { resourceId, objectKey: resource.objectKey },
        },
        tx
      )
    })
    await this.storage.deleteObject(resource.objectKey).catch(() => undefined)
    return { ok: true as const }
  }

  // --- Lesson video (authoring) -------------------------------------------

  private async requireVideo(lessonId: string) {
    const row = await db.query.lessonVideo.findFirst({
      where: eq(lessonVideo.lessonId, lessonId),
    })
    if (!row) apiError(HttpStatus.NOT_FOUND, "Video not found")
    return row
  }

  /** Attaches (or, on a draft course, replaces by remove-then-add) a lesson video. */
  async createVideo(
    actorId: string,
    lessonId: string,
    input: VideoCreateInput,
    conditions: SQL
  ) {
    const { courseId } = await this.courseForLesson(
      actorId,
      lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)

    if (!input.objectKey.startsWith(`videos/${actorId}/`)) {
      apiError(HttpStatus.BAD_REQUEST, "Invalid upload object key.")
    }
    const info = await this.storage.headObject(input.objectKey)
    if (!info) {
      apiError(HttpStatus.BAD_REQUEST, "The uploaded video could not be found.")
    }
    const mimeType = info.contentType ?? ""
    this.validateVideoUpload({
      contentType: mimeType,
      sizeBytes: info.sizeBytes ?? 0,
    })
    const [pending] = await db
      .select({ sizeBytes: storagePendingUpload.sizeBytes })
      .from(storagePendingUpload)
      .where(eq(storagePendingUpload.objectKey, input.objectKey))
      .limit(1)
    const size = info.sizeBytes ?? 0
    const delta = size - (pending?.sizeBytes ?? 0)
    if (delta > 0) await this.assertQuota(delta)

    return await db.transaction(async (tx) => {
      const existing = await tx.query.lessonVideo.findFirst({
        columns: { id: true },
        where: eq(lessonVideo.lessonId, lessonId),
      })
      if (existing) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "This lesson already has a video. Remove it before attaching a new one."
        )
      }
      const duplicate = await tx.query.lessonVideo.findFirst({
        columns: { id: true },
        where: eq(lessonVideo.objectKey, input.objectKey),
      })
      if (duplicate) {
        apiError(HttpStatus.BAD_REQUEST, "This video file is already attached.")
      }

      const [row] = await tx
        .insert(lessonVideo)
        .values({
          id: crypto.randomUUID(),
          lessonId,
          objectKey: input.objectKey,
          mimeType,
          sizeBytes: info.sizeBytes ?? 0,
          durationSeconds: input.durationSeconds ?? null,
          completionThresholdPercent: input.completionThresholdPercent,
          uploadedBy: actorId,
        })
        .returning()
      if (!row)
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save video")

      await tx
        .delete(storagePendingUpload)
        .where(eq(storagePendingUpload.objectKey, input.objectKey))

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "VIDEO_UPLOADED",
          resourceType: "course",
          resourceId: courseId,
          newValues: { videoId: row.id, lessonId, sizeBytes: row.sizeBytes },
        },
        tx
      )
      return serializeVideo(row)
    })
  }

  async removeVideo(actorId: string, lessonId: string, conditions: SQL) {
    const { courseId } = await this.courseForLesson(
      actorId,
      lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)
    const videoRow = await this.requireVideo(lessonId)
    const children = await db.query.lessonVideo.findFirst({
      where: eq(lessonVideo.id, videoRow.id),
      with: { captions: true, renditions: true },
    })

    await db.transaction(async (tx) => {
      await tx.delete(lessonVideo).where(eq(lessonVideo.id, videoRow.id))
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "VIDEO_REMOVED",
          resourceType: "course",
          resourceId: courseId,
          oldValues: { videoId: videoRow.id, lessonId },
        },
        tx
      )
    })

    const keys = [
      videoRow.objectKey,
      ...(children?.captions.map((row) => row.objectKey) ?? []),
      ...(children?.renditions.map((row) => row.objectKey) ?? []),
    ]
    await Promise.all(
      keys.map((key) => this.storage.deleteObject(key).catch(() => undefined))
    )
    return { ok: true as const }
  }

  async captionUploadUrl(
    actorId: string,
    lessonId: string,
    input: CaptionUploadUrlInput,
    conditions: SQL
  ) {
    const { courseId } = await this.courseForLesson(
      actorId,
      lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)
    await this.requireVideo(lessonId)
    this.validateCaptionUpload({ sizeBytes: input.sizeBytes })

    const objectKey = `captions/${crypto.randomUUID()}.vtt`
    const uploadUrl = await this.storage.presignPut(objectKey, {
      contentType: "text/vtt",
      sizeBytes: input.sizeBytes,
    })
    return {
      uploadUrl,
      objectKey,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    }
  }

  async createCaption(
    actorId: string,
    lessonId: string,
    input: CaptionCreateInput,
    conditions: SQL
  ) {
    const { courseId } = await this.courseForLesson(
      actorId,
      lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)
    const videoRow = await this.requireVideo(lessonId)

    const info = await this.storage.headObject(input.objectKey)
    if (!info) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "The uploaded caption file could not be found."
      )
    }
    this.validateCaptionUpload({ sizeBytes: info.sizeBytes ?? 0 })

    return await db.transaction(async (tx) => {
      const duplicate = await tx.query.lessonVideoCaption.findFirst({
        columns: { id: true },
        where: and(
          eq(lessonVideoCaption.videoId, videoRow.id),
          eq(lessonVideoCaption.language, input.language)
        ),
      })
      if (duplicate) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "A caption track for this language already exists."
        )
      }
      const [row] = await tx
        .insert(lessonVideoCaption)
        .values({
          id: crypto.randomUUID(),
          videoId: videoRow.id,
          language: input.language,
          label: input.label,
          objectKey: input.objectKey,
        })
        .returning()
      if (!row)
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save caption")

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "MEDIA_UPLOADED",
          resourceType: "course",
          resourceId: courseId,
          newValues: {
            lessonId,
            kind: "caption",
            language: row.language,
          },
        },
        tx
      )
      return {
        id: row.id,
        language: row.language,
        label: row.label,
        createdAt: row.createdAt,
      }
    })
  }

  async renditionUploadUrl(
    actorId: string,
    lessonId: string,
    input: RenditionUploadUrlInput,
    conditions: SQL
  ) {
    const { courseId } = await this.courseForLesson(
      actorId,
      lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)
    await this.requireVideo(lessonId)
    this.validateVideoUpload({
      contentType: "video/mp4",
      sizeBytes: input.sizeBytes,
    })

    const objectKey = `renditions/${crypto.randomUUID()}`
    const uploadUrl = await this.storage.presignPut(objectKey, {
      contentType: "video/mp4",
      sizeBytes: input.sizeBytes,
    })
    return {
      uploadUrl,
      objectKey,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    }
  }

  async createRendition(
    actorId: string,
    lessonId: string,
    input: RenditionCreateInput,
    conditions: SQL
  ) {
    const { courseId } = await this.courseForLesson(
      actorId,
      lessonId,
      conditions
    )
    await this.assertMediaEditable(courseId)
    const videoRow = await this.requireVideo(lessonId)

    const info = await this.storage.headObject(input.objectKey)
    if (!info) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "The uploaded rendition could not be found."
      )
    }
    this.validateVideoUpload({
      sizeBytes: info.sizeBytes ?? 0,
      contentType: "video/mp4",
    })

    return await db.transaction(async (tx) => {
      const duplicate = await tx.query.lessonVideoRendition.findFirst({
        columns: { id: true },
        where: and(
          eq(lessonVideoRendition.videoId, videoRow.id),
          eq(lessonVideoRendition.label, input.label)
        ),
      })
      if (duplicate) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "A rendition with this label already exists."
        )
      }
      const [row] = await tx
        .insert(lessonVideoRendition)
        .values({
          id: crypto.randomUUID(),
          videoId: videoRow.id,
          label: input.label,
          heightPx: input.heightPx,
          objectKey: input.objectKey,
        })
        .returning()
      if (!row)
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save rendition")

      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "MEDIA_UPLOADED",
          resourceType: "course",
          resourceId: courseId,
          newValues: {
            lessonId,
            kind: "rendition",
            label: row.label,
          },
        },
        tx
      )
      return {
        id: row.id,
        label: row.label,
        heightPx: row.heightPx,
        createdAt: row.createdAt,
      }
    })
  }

  private async loadResource(resourceId: string) {
    const row = await db.query.courseResource.findFirst({
      where: eq(courseResource.id, resourceId),
    })
    if (!row) apiError(HttpStatus.NOT_FOUND, "Material not found")
    return row
  }

  /** Verifies the actor has an enrollment in the course that owns the lesson. */
  private async assertLearnerEnrollment(
    actorId: string,
    conditions: SQL,
    courseId: string
  ): Promise<{ enrollmentId: string }> {
    // Own enrollment only — managers' coarse Enrollment read must not open
    // another learner's media. Prefer active when a completed row also exists.
    const row =
      (await db.query.enrollment.findFirst({
        columns: { id: true },
        where: and(
          conditions,
          eq(enrollment.employeeId, actorId),
          eq(enrollment.courseId, courseId),
          eq(enrollment.status, "active")
        ),
      })) ??
      (await db.query.enrollment.findFirst({
        columns: { id: true },
        where: and(
          conditions,
          eq(enrollment.employeeId, actorId),
          eq(enrollment.courseId, courseId),
          eq(enrollment.status, "completed")
        ),
      }))
    if (!row) {
      apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
    }
    return { enrollmentId: row.id }
  }

  /** Loads a lesson's video with its caption tracks and renditions, or null. */
  private async loadLessonVideo(lessonId: string) {
    return await db.query.lessonVideo.findFirst({
      where: eq(lessonVideo.lessonId, lessonId),
      with: {
        captions: { orderBy: (table, { asc }) => [asc(table.language)] },
        renditions: { orderBy: (table, { asc }) => [asc(table.heightPx)] },
      },
    })
  }

  /** Learner view of a lesson's media: signed URLs, no object keys. */
  async learnerLessonMedia(actorId: string, lessonId: string, conditions: SQL) {
    const lessonRow = await db.query.lesson.findFirst({
      columns: { id: true, moduleId: true },
      where: eq(lesson.id, lessonId),
    })
    if (!lessonRow) apiError(HttpStatus.NOT_FOUND, "Lesson not found")
    const moduleRow = await db.query.courseModule.findFirst({
      columns: { courseId: true },
      where: eq(courseModule.id, lessonRow.moduleId),
    })
    if (!moduleRow) apiError(HttpStatus.NOT_FOUND, "Module not found")

    const { enrollmentId } = await this.assertLearnerEnrollment(
      actorId,
      conditions,
      moduleRow.courseId
    )

    const resources = await db.query.courseResource.findMany({
      where: eq(courseResource.lessonId, lessonId),
      orderBy: (table, { asc }) => [asc(table.createdAt)],
    })
    const serialized = await Promise.all(
      resources.map(async (row) => ({
        ...serializeResource(row),
        url: await this.storage.presignGet(row.objectKey, {
          disposition: row.downloadAllowed ? "attachment" : "inline",
          filename: row.downloadAllowed ? row.title : undefined,
          contentType: row.mimeType,
        }),
      }))
    )

    const videoRow = await this.loadLessonVideo(lessonId)
    let video: {
      streamUrl: string
      mimeType: string
      durationSeconds: number | null
      completionThresholdPercent: number
      lastPositionSeconds: number
      percent: number
      captions: Array<{ language: string; label: string; url: string }>
      renditions: Array<{ label: string; heightPx: number; url: string }>
    } | null = null
    if (videoRow) {
      // The learner's own saved viewing position for resume (LRN-004).
      const progressRow = await db.query.videoProgress.findFirst({
        columns: { positionSeconds: true, percent: true },
        where: and(
          eq(videoProgress.enrollmentId, enrollmentId),
          eq(videoProgress.lessonId, lessonId)
        ),
      })
      const streamUrl = await this.storage.presignStream(videoRow.objectKey, {
        contentType: videoRow.mimeType,
      })
      video = {
        streamUrl,
        mimeType: videoRow.mimeType,
        durationSeconds: videoRow.durationSeconds,
        completionThresholdPercent: videoRow.completionThresholdPercent,
        lastPositionSeconds: progressRow?.positionSeconds ?? 0,
        percent: progressRow?.percent ?? 0,
        captions: await Promise.all(
          videoRow.captions.map(async (caption) => ({
            language: caption.language,
            label: caption.label,
            url: await this.storage.presignGet(caption.objectKey, {
              disposition: "inline",
              contentType: "text/vtt",
            }),
          }))
        ),
        renditions: await Promise.all(
          videoRow.renditions.map(async (rendition) => ({
            label: rendition.label,
            heightPx: rendition.heightPx,
            url: await this.storage.presignStream(rendition.objectKey, {
              contentType: videoRow.mimeType,
            }),
          }))
        ),
      }
    }

    return { video, resources: serialized }
  }

  /** A fresh signed video stream URL, gated on the actor's own enrollment. */
  async videoStreamUrl(actorId: string, lessonId: string, conditions: SQL) {
    const lessonRow = await db.query.lesson.findFirst({
      columns: { moduleId: true },
      where: eq(lesson.id, lessonId),
    })
    if (!lessonRow) apiError(HttpStatus.NOT_FOUND, "Lesson not found")
    const moduleRow = await db.query.courseModule.findFirst({
      columns: { courseId: true },
      where: eq(courseModule.id, lessonRow.moduleId),
    })
    if (!moduleRow) apiError(HttpStatus.NOT_FOUND, "Module not found")

    await this.assertLearnerEnrollment(actorId, conditions, moduleRow.courseId)

    const videoRow = await this.loadLessonVideo(lessonId)
    if (!videoRow) apiError(HttpStatus.NOT_FOUND, "Video not found")
    return {
      streamUrl: await this.storage.presignStream(videoRow.objectKey, {
        contentType: videoRow.mimeType,
      }),
      mimeType: videoRow.mimeType,
    }
  }

  /** A fresh signed URL for one resource, honoring download vs view-only. */
  async resourceUrl(actorId: string, resourceId: string, conditions: SQL) {
    const resource = await this.loadResource(resourceId)
    const lessonRow = await db.query.lesson.findFirst({
      columns: { moduleId: true },
      where: eq(lesson.id, resource.lessonId),
    })
    if (!lessonRow) apiError(HttpStatus.NOT_FOUND, "Lesson not found")
    const moduleRow = await db.query.courseModule.findFirst({
      columns: { courseId: true },
      where: eq(courseModule.id, lessonRow.moduleId),
    })
    if (!moduleRow) apiError(HttpStatus.NOT_FOUND, "Module not found")

    await this.assertLearnerEnrollment(actorId, conditions, moduleRow.courseId)

    const url = await this.storage.presignGet(resource.objectKey, {
      disposition: resource.downloadAllowed ? "attachment" : "inline",
      filename: resource.downloadAllowed ? resource.title : undefined,
      contentType: resource.mimeType,
    })
    return {
      url,
      disposition: resource.downloadAllowed ? "attachment" : "inline",
    }
  }
}
