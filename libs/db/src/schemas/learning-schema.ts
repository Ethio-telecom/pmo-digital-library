import { relations } from "drizzle-orm"
import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { user } from "./auth-schema.js"

/**
 * Employee training profile. Shares its primary key with `user` (employee.id =
 * user.id) so learner-scoped authorization conditions can reference it directly,
 * while keeping training data separate from authentication records.
 */
export const employee = pgTable(
  "employee",
  {
    id: text("id")
      .primaryKey()
      .references(() => user.id, { onDelete: "restrict" }),
    employeeNumber: text("employee_number").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("employee_employee_number_uidx").on(table.employeeNumber),
  ]
)

export const employeeRelations = relations(employee, ({ one }) => ({
  user: one(user, {
    fields: [employee.id],
    references: [user.id],
  }),
}))
