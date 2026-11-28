import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { EmployeesController } from "./employees.controller.js"
import { EmployeesService } from "./employees.service.js"

@Module({
  imports: [AuthzModule],
  controllers: [EmployeesController],
  providers: [EmployeesService],
})
export class EmployeesModule {}
