import { AuthzService, an } from "@et/authz"
import {
  MEDIA_MAX_BYTES,
  type MediaKind,
  type MediaUploadUrlInput,
  mediaKindForMime,
  type ResourceCreateInput,
  type ResourceUpdateInput,
} from "@et/contracts"
import {
  course,
  courseModule,
  courseResource,
  db,
  enrollment,
  lesson,
  organizationStorage,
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

@Injectable()
export class MediaService {
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(STORAGE) private readonly storage: StoragePort,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  /** Total stored bytes across resources (video sizes join this in S2). */
  private async usageBytes(): Promise<number> {
    const [row] = await db
      .select({
        value: sql<number>`coalesce(sum(${courseResource.sizeBytes}), 0)`,
      })
      .from(courseResource)
    return Number(row?.value ?? 0)
  }

  private async quotaBytes(): Promise<number> {
    const row = await db.query.organizationStorage.findFirst({
      columns: { quotaBytes: true },
      where: eq(organizationStorage.id, DEFAULT_ORG_ID),
    })
    return row?.quotaBytes ?? env.STORAGE_QUOTA_BYTES
  }

  private async assertQuota(additionalBytes: number) {
    const [usage, quota] = await Promise.all([
      this.usageBytes(),
      this.quotaBytes(),
    ])
    if (usage + additionalBytes > quota) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This upload would exceed the organization's storage quota."
      )
    }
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

  private validateUpload(input: {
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
    this.validateUpload(input)
    await this.assertQuota(input.sizeBytes)

    const objectKey = `resources/${input.kind}/${crypto.randomUUID()}`
    const uploadUrl = await this.storage.presignPut(objectKey, {
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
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

    const info = await this.storage.headObject(input.objectKey)
    if (!info) {
      apiError(HttpStatus.BAD_REQUEST, "The uploaded file could not be found.")
    }
    const mimeType = info.contentType ?? ""
    this.validateUpload({
      kind: input.kind,
      contentType: mimeType,
      sizeBytes: info.sizeBytes ?? 0,
    })
    await this.assertQuota(info.sizeBytes ?? 0)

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

  private async loadResource(resourceId: string) {
    const row = await db.query.courseResource.findFirst({
      where: eq(courseResource.id, resourceId),
    })
    if (!row) apiError(HttpStatus.NOT_FOUND, "Material not found")
    return row
  }

  /** Verifies the actor has an enrollment in the course that owns the lesson. */
  private async assertLearnerEnrollment(
    conditions: SQL,
    courseId: string
  ): Promise<void> {
    const row = await db.query.enrollment.findFirst({
      columns: { id: true },
      where: and(conditions, eq(enrollment.courseId, courseId)),
    })
    if (!row) {
      apiError(HttpStatus.FORBIDDEN, "You are not enrolled in this course.")
    }
  }

  /** Learner view of a lesson's media: signed URLs, no object keys. */
  async learnerLessonMedia(lessonId: string, conditions: SQL) {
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

    await this.assertLearnerEnrollment(conditions, moduleRow.courseId)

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
    // Video lands in S2; keep the response shape stable from the start.
    return { video: null, resources: serialized }
  }

  /** A fresh signed URL for one resource, honoring download vs view-only. */
  async resourceUrl(resourceId: string, conditions: SQL) {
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

    await this.assertLearnerEnrollment(conditions, moduleRow.courseId)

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
