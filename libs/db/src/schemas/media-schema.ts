import { relations } from "drizzle-orm"
import {
  bigint,
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core"
import { user } from "./auth-schema.js"
import { lesson } from "./learning-schema.js"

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
