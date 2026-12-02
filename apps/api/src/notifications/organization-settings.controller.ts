import { UsePermision } from "@et/authz"
import {
  type OrganizationSettingsInput,
  organizationSettingsInputSchema,
} from "@et/contracts"
import { Body, Controller, Get, Inject, Patch } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { OrganizationSettingsService } from "./organization-settings.service.js"

@Controller("organization-settings")
export class OrganizationSettingsController {
  constructor(
    @Inject(OrganizationSettingsService)
    private readonly settings: OrganizationSettingsService
  ) {}

  @Get()
  @UsePermision("read", "OrganizationSettings")
  get(@Session() session: UserSession) {
    return this.settings.get(session.user.id)
  }

  @Patch()
  @UsePermision("update", "OrganizationSettings")
  update(
    @Session() session: UserSession,
    @Body({ schema: organizationSettingsInputSchema })
    body: OrganizationSettingsInput
  ) {
    return this.settings.update(session.user.id, body)
  }
}
