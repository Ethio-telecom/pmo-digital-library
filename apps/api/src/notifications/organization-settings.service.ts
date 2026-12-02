import { AuthzService, an } from "@et/authz"
import type { OrganizationSettingsInput } from "@et/contracts"
import { db, organizationSettings } from "@et/db"
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
import { eq } from "drizzle-orm"
import { apiError } from "../http/api-error.js"

const DEFAULT_SETTINGS_ID = "default"

@Injectable()
export class OrganizationSettingsService {
  constructor(
    @Inject(AuthzService)
    private readonly authz: AuthzService
  ) {}

  async get(actorId: string) {
    const row = await this.ensureDefault()
    await this.authz.assert(actorId, "read", an("OrganizationSettings", row))
    return serializeSettings(row)
  }

  async update(actorId: string, input: OrganizationSettingsInput) {
    const existing = await this.ensureDefault()
    await this.authz.assert(
      actorId,
      "update",
      an("OrganizationSettings", existing),
      ["assignmentReminderHoursBefore"]
    )

    const [row] = await db
      .update(organizationSettings)
      .set({
        ...(input.assignmentReminderHoursBefore !== undefined
          ? {
              assignmentReminderHoursBefore:
                input.assignmentReminderHoursBefore,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(organizationSettings.id, DEFAULT_SETTINGS_ID))
      .returning()

    if (!row) {
      apiError(
        HttpStatus.INTERNAL_SERVER_ERROR,
        "Unable to update organization settings"
      )
    }
    return serializeSettings(row)
  }

  async reminderHoursDefault() {
    const row = await this.ensureDefault()
    return row.assignmentReminderHoursBefore
  }

  private async ensureDefault() {
    const existing = await db.query.organizationSettings.findFirst({
      where: eq(organizationSettings.id, DEFAULT_SETTINGS_ID),
    })
    if (existing) return existing

    await db
      .insert(organizationSettings)
      .values({
        id: DEFAULT_SETTINGS_ID,
        assignmentReminderHoursBefore: 24,
      })
      .onConflictDoNothing({ target: organizationSettings.id })

    const again = await db.query.organizationSettings.findFirst({
      where: eq(organizationSettings.id, DEFAULT_SETTINGS_ID),
    })
    if (!again) {
      apiError(
        HttpStatus.INTERNAL_SERVER_ERROR,
        "Unable to load organization settings"
      )
    }
    return again
  }
}

function serializeSettings(row: typeof organizationSettings.$inferSelect) {
  return {
    id: row.id,
    assignmentReminderHoursBefore: row.assignmentReminderHoursBefore,
    updatedAt: row.updatedAt,
  }
}
