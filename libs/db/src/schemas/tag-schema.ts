import { relations } from "drizzle-orm"
import {
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core"
import { project } from "./project-schema.js"
import { task } from "./task-schema.js"

export const tag = pgTable(
  "tag",
  {
    id: text("id").primaryKey(),
    label: text("label").notNull(),
    color: text("color").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("tag_label_idx").on(table.label)]
)

export const projectTag = pgTable(
  "project_tag",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.tagId] }),
    index("project_tag_tagId_idx").on(table.tagId),
  ]
)

export const tagRelations = relations(tag, ({ many }) => ({
  projectTags: many(projectTag),
}))

export const projectRelations = relations(project, ({ many }) => ({
  projectTags: many(projectTag),
  tasks: many(task),
}))

export const projectTagRelations = relations(projectTag, ({ one }) => ({
  project: one(project, {
    fields: [projectTag.projectId],
    references: [project.id],
  }),
  tag: one(tag, {
    fields: [projectTag.tagId],
    references: [tag.id],
  }),
}))
