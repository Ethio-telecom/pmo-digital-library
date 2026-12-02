import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core"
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

/** Per-channel delivery attempts for a notification (in-app + email). */
export const notificationDelivery = pgTable(
  "notification_delivery",
  {
    id: text("id").primaryKey(),
    notificationId: text("notification_id")
      .notNull()
      .references(() => notification.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(), // 'in_app' | 'email'
    status: text("status").notNull(), // 'pending' | 'sent' | 'failed'
    attemptCount: integer("attempt_count").notNull().default(0),
    lastError: text("last_error"),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("notification_delivery_status_idx").on(table.status, table.updatedAt),
    index("notification_delivery_notification_idx").on(table.notificationId),
  ]
)

/** Singleton org defaults (assignment reminder lead time, etc.). */
export const organizationSettings = pgTable("organization_settings", {
  id: text("id").primaryKey().default("default"),
  assignmentReminderHoursBefore: integer("assignment_reminder_hours_before")
    .notNull()
    .default(24),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
})
