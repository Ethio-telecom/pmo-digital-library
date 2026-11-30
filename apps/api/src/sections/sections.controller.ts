import { Conditions, UsePermision } from "@et/authz"
import {
  type SectionInput,
  type SectionListQuery,
  type SectionUpdateInput,
  sectionInputSchema,
  sectionListQuerySchema,
  sectionUpdateInputSchema,
} from "@et/contracts"
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { SQL } from "drizzle-orm"
import { SectionsService } from "./sections.service.js"

@Controller("sections")
export class SectionsController {
  constructor(
    @Inject(SectionsService) private readonly sections: SectionsService
  ) {}

  @Get()
  @UsePermision("read", "Section")
  page(
    @Query({ schema: sectionListQuerySchema }) query: SectionListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.sections.page(query, conditions)
  }

  @Get(":id")
  @UsePermision("read", "Section")
  findOne(@Param("id") id: string, @Conditions() conditions: SQL) {
    return this.sections.findOne(id, conditions)
  }

  @Post()
  @UsePermision("create", "Section")
  create(
    @Session() session: UserSession,
    @Body({ schema: sectionInputSchema }) body: SectionInput
  ) {
    return this.sections.create(session.user.id, body)
  }

  @Patch(":id")
  @UsePermision("update", "Section")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: sectionUpdateInputSchema }) body: SectionUpdateInput
  ) {
    return this.sections.update(session.user.id, id, body)
  }
}
