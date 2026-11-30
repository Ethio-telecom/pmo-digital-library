import { Conditions, UsePermision } from "@et/authz"
import {
  type DepartmentInput,
  type DepartmentListQuery,
  type DepartmentUpdateInput,
  departmentInputSchema,
  departmentListQuerySchema,
  departmentUpdateInputSchema,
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
import { DepartmentsService } from "./departments.service.js"

@Controller("departments")
export class DepartmentsController {
  constructor(
    @Inject(DepartmentsService) private readonly departments: DepartmentsService
  ) {}

  @Get()
  @UsePermision("read", "Department")
  page(
    @Query({ schema: departmentListQuerySchema }) query: DepartmentListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.departments.page(query, conditions)
  }

  @Get(":id")
  @UsePermision("read", "Department")
  findOne(@Param("id") id: string, @Conditions() conditions: SQL) {
    return this.departments.findOne(id, conditions)
  }

  @Post()
  @UsePermision("create", "Department")
  create(
    @Session() session: UserSession,
    @Body({ schema: departmentInputSchema }) body: DepartmentInput
  ) {
    return this.departments.create(session.user.id, body)
  }

  @Patch(":id")
  @UsePermision("update", "Department")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: departmentUpdateInputSchema }) body: DepartmentUpdateInput
  ) {
    return this.departments.update(session.user.id, id, body)
  }
}
