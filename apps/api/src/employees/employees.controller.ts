import { Conditions, UsePermision } from "@et/authz"
import {
  type EmployeeInput,
  type EmployeeListQuery,
  type EmployeeUpdateInput,
  employeeInputSchema,
  employeeListQuerySchema,
  employeeUpdateInputSchema,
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
import { EmployeesService } from "./employees.service.js"

@Controller("employees")
export class EmployeesController {
  constructor(
    @Inject(EmployeesService) private readonly employees: EmployeesService
  ) {}

  @Get()
  @UsePermision("read", "Employee")
  page(
    @Session() session: UserSession,
    @Query({ schema: employeeListQuerySchema }) query: EmployeeListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.employees.page(session.user.id, query, conditions)
  }

  @Get(":id")
  @UsePermision("read", "Employee")
  findOne(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.employees.findOne(session.user.id, id, conditions)
  }

  @Post()
  @UsePermision("create", "Employee")
  create(
    @Session() session: UserSession,
    @Body({ schema: employeeInputSchema }) body: EmployeeInput
  ) {
    return this.employees.create(session.user.id, body)
  }

  @Patch(":id")
  @UsePermision("update", "Employee")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: employeeUpdateInputSchema }) body: EmployeeUpdateInput,
    @Conditions() conditions: SQL
  ) {
    return this.employees.update(session.user.id, id, body, conditions)
  }
}
