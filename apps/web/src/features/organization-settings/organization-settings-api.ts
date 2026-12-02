import {
  type OrganizationSettingsInput,
  organizationSettingsInputSchema,
} from "@et/contracts"
import { queryOptions } from "@tanstack/react-query"
import { api, json } from "@/lib/api"

export type OrganizationSettings = {
  id: string
  assignmentReminderHoursBefore: number
  updatedAt: string
}

export async function getOrganizationSettings(): Promise<OrganizationSettings> {
  return api<OrganizationSettings>("/api/v1/organization-settings")
}

export async function updateOrganizationSettings(
  input: OrganizationSettingsInput
): Promise<OrganizationSettings> {
  return api<OrganizationSettings>(
    "/api/v1/organization-settings",
    json("PATCH", input)
  )
}

export type { OrganizationSettingsInput }
export { organizationSettingsInputSchema }

export const organizationSettingsQueryOptions = queryOptions({
  queryKey: ["organization-settings"] as const,
  queryFn: () => getOrganizationSettings(),
})
