import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { user } from "./auth-schema.js"

export const notification = pgTable(
  "notification",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    data: jsonb("data").$type<Record<string, unknown> | null>(),
    actionUrl: text("action_url"),
    readAt: timestamp("read_at"),
    createdAt: timestamp("created_at", { precision: 3 }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("notification_user_created_idx").on(
      table.userId,
      table.createdAt,
      table.id
    ),
    index("notification_user_read_created_idx").on(
      table.userId,
      table.readAt,
      table.createdAt
    ),
  ]
)
