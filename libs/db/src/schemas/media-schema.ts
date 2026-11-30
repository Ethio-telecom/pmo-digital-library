import { relations } from "drizzle-orm"
import {
  bigint,
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core"
import { user } from "./auth-schema.js"
import { enrollment, lesson } from "./learning-schema.js"

/**
 * Downloadable/view-only learning materials. Bytes live in object storage; this
 * row keeps only metadata plus the object key. A resource belongs to one lesson;
 * removing the lesson cascades its rows (objects are swept separately).
 */
export const mediaKind = pgEnum("media_kind", ["document", "audio", "image"])

export const courseResource = pgTable(
  "course_resource",
  {
    id: text("id").primaryKey(),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => lesson.id, { onDelete: "cascade" }),
    kind: mediaKind("kind").notNull(),
    title: text("title").notNull(),
    objectKey: text("object_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    downloadAllowed: boolean("download_allowed").default(true).notNull(),
    uploadedBy: text("uploaded_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("course_resource_object_key_uidx").on(table.objectKey),
    index("course_resource_lesson_idx").on(table.lessonId),
  ]
)

export const courseResourceRelations = relations(courseResource, ({ one }) => ({
  lesson: one(lesson, {
    fields: [courseResource.lessonId],
    references: [lesson.id],
  }),
}))

/**
 * The single in-browser video for a lesson (one per lesson this increment).
 * Bytes live in object storage; this row keeps metadata + object key. Caption
 * tracks and alternate renditions are child rows. Removing the lesson cascades
 * the video and its children (objects are swept separately).
 */
export const lessonVideo = pgTable(
  "lesson_video",
  {
    id: text("id").primaryKey(),
    lessonId: text("lesson_id")
      .notNull()
      .unique()
      .references(() => lesson.id, { onDelete: "cascade" }),
    objectKey: text("object_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    durationSeconds: integer("duration_seconds"),
    completionThresholdPercent: integer("completion_threshold_percent")
      .default(90)
      .notNull(),
    uploadedBy: text("uploaded_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("lesson_video_object_key_uidx").on(table.objectKey)]
)

export const lessonVideoRelations = relations(lessonVideo, ({ one, many }) => ({
  lesson: one(lesson, {
    fields: [lessonVideo.lessonId],
    references: [lesson.id],
  }),
  captions: many(lessonVideoCaption),
  renditions: many(lessonVideoRendition),
}))

/** An optional WebVTT subtitle/caption track for a lesson video. */
export const lessonVideoCaption = pgTable(
  "lesson_video_caption",
  {
    id: text("id").primaryKey(),
    videoId: text("video_id")
      .notNull()
      .references(() => lessonVideo.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    label: text("label").notNull(),
    objectKey: text("object_key").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("lesson_video_caption_video_lang_uidx").on(
      table.videoId,
      table.language
    ),
  ]
)

export const lessonVideoCaptionRelations = relations(
  lessonVideoCaption,
  ({ one }) => ({
    video: one(lessonVideo, {
      fields: [lessonVideoCaption.videoId],
      references: [lessonVideo.id],
    }),
  })
)

/** An optional alternate rendition (instructor-uploaded) for a lesson video. */
export const lessonVideoRendition = pgTable(
  "lesson_video_rendition",
  {
    id: text("id").primaryKey(),
    videoId: text("video_id")
      .notNull()
      .references(() => lessonVideo.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    heightPx: integer("height_px").notNull(),
    objectKey: text("object_key").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("lesson_video_rendition_video_label_uidx").on(
      table.videoId,
      table.label
    ),
  ]
)

export const lessonVideoRenditionRelations = relations(
  lessonVideoRendition,
  ({ one }) => ({
    video: one(lessonVideo, {
      fields: [lessonVideoRendition.videoId],
      references: [lessonVideo.id],
    }),
  })
)

/**
 * A learner's mutable playback position and watched progress for one lesson
 * video, unique per (enrollment, lesson). Distinct from `lesson_progress` (which
 * records *completion*, immutable and timestamped): this row accumulates viewing
 * across sessions so the player can resume and complete at the threshold
 * (LRN-004, LRN-007). Completion is still written once to `lesson_progress`.
 */
export const videoProgress = pgTable(
  "video_progress",
  {
    id: text("id").primaryKey(),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => lesson.id, { onDelete: "cascade" }),
    positionSeconds: integer("position_seconds").default(0).notNull(),
    durationSeconds: integer("duration_seconds"),
    percent: integer("percent").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("video_progress_enrollment_lesson_uidx").on(
      table.enrollmentId,
      table.lessonId
    ),
  ]
)

export const videoProgressRelations = relations(videoProgress, ({ one }) => ({
  enrollment: one(enrollment, {
    fields: [videoProgress.enrollmentId],
    references: [enrollment.id],
  }),
  lesson: one(lesson, {
    fields: [videoProgress.lessonId],
    references: [lesson.id],
  }),
}))

/**
 * Per-organization storage quota. Single seeded row (`id = 'default'`) this
 * increment; resources/videos gain an `orgId` when CAP-22 multi-organization
 * lands. When no row exists the service falls back to the configured default.
 */
export const organizationStorage = pgTable("organization_storage", {
  id: text("id").primaryKey(),
  quotaBytes: bigint("quota_bytes", { mode: "number" }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
})

/**
 * Bytes reserved by a presigned PUT that is not yet linked to a resource /
 * video / assignment submission. Counted toward quota so orphaned uploads
 * cannot bypass STORAGE_QUOTA_BYTES.
 */
export const storagePendingUpload = pgTable(
  "storage_pending_upload",
  {
    objectKey: text("object_key").primaryKey(),
    sizeBytes: integer("size_bytes").notNull(),
    actorId: text("actor_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("storage_pending_upload_created_idx").on(table.createdAt)]
)
