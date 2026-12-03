import { relations, sql } from "drizzle-orm"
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
import { department } from "./learning-schema.js"

export const libraryCategoryStatus = pgEnum("library_category_status", [
  "active",
  "archived",
])
export const libraryDocumentStatus = pgEnum("library_document_status", [
  "draft",
  "published",
  "unpublished",
  "archived",
])

export const libraryCategory = pgTable(
  "library_category",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    parentId: text("parent_id"),
    status: libraryCategoryStatus("status").default("active").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("library_category_parent_idx").on(table.parentId),
    uniqueIndex("library_category_parent_name_uidx").on(
      table.parentId,
      table.name
    ),
    uniqueIndex("library_category_root_name_uidx")
      .on(table.name)
      .where(sql`${table.parentId} is null`),
  ]
)

export const libraryDocument = pgTable(
  "library_document",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    categoryId: text("category_id")
      .notNull()
      .references(() => libraryCategory.id, { onDelete: "restrict" }),
    subcategoryId: text("subcategory_id").references(() => libraryCategory.id, {
      onDelete: "restrict",
    }),
    author: text("author"),
    issuingDepartmentId: text("issuing_department_id").references(
      () => department.id,
      { onDelete: "set null" }
    ),
    publicationDate: timestamp("publication_date"),
    language: text("language"),
    coverObjectKey: text("cover_object_key"),
    status: libraryDocumentStatus("status").default("draft").notNull(),
    isFeatured: boolean("is_featured").default(false).notNull(),
    isImportant: boolean("is_important").default(false).notNull(),
    currentVersionId: text("current_version_id"),
    publishedAt: timestamp("published_at"),
    expirationDate: timestamp("expiration_date"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("library_document_category_idx").on(table.categoryId),
    index("library_document_status_idx").on(table.status),
  ]
)

export const libraryDocumentVersion = pgTable(
  "library_document_version",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => libraryDocument.id, { onDelete: "cascade" }),
    versionNumber: text("version_number").notNull(),
    objectKey: text("object_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
    changeDescription: text("change_description"),
  },
  (table) => [
    uniqueIndex("library_document_version_number_uidx").on(
      table.documentId,
      table.versionNumber
    ),
    uniqueIndex("library_document_version_object_key_uidx").on(table.objectKey),
  ]
)

export const libraryDocumentTag = pgTable(
  "library_document_tag",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => libraryDocument.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
  },
  (table) => [
    uniqueIndex("library_document_tag_uidx").on(table.documentId, table.tag),
    index("library_document_tag_tag_idx").on(table.tag),
  ]
)

export const libraryDocumentRelations = relations(
  libraryDocument,
  ({ one, many }) => ({
    category: one(libraryCategory, {
      fields: [libraryDocument.categoryId],
      references: [libraryCategory.id],
      relationName: "libraryDocumentCategory",
    }),
    subcategory: one(libraryCategory, {
      fields: [libraryDocument.subcategoryId],
      references: [libraryCategory.id],
      relationName: "libraryDocumentSubcategory",
    }),
    issuingDepartment: one(department, {
      fields: [libraryDocument.issuingDepartmentId],
      references: [department.id],
    }),
    versions: many(libraryDocumentVersion),
    tags: many(libraryDocumentTag),
  })
)
