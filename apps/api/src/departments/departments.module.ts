import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { DepartmentsController } from "./departments.controller.js"
import { DepartmentsService } from "./departments.service.js"

@Module({
  imports: [AuthzModule],
  controllers: [DepartmentsController],
  providers: [DepartmentsService],
  exports: [DepartmentsService],
})
export class DepartmentsModule {}
