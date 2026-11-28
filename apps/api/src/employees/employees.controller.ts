import { Conditions, UsePermision } from "@et/authz"
import {
  type EmployeeInput,
  type EmployeeListQuery,
  employeeInputSchema,
  employeeListQuerySchema,
} from "@et/contracts"
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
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
    @Query({ schema: employeeListQuerySchema }) query: EmployeeListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.employees.page(query, conditions)
  }

  @Get(":id")
  @UsePermision("read", "Employee")
  findOne(@Param("id") id: string, @Conditions() conditions: SQL) {
    return this.employees.findOne(id, conditions)
  }

  @Post()
  @UsePermision("create", "Employee")
  create(
    @Session() session: UserSession,
    @Body({ schema: employeeInputSchema }) body: EmployeeInput
  ) {
    return this.employees.create(session.user.id, body)
  }
}
