import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import {
  CoursesController,
  LessonsController,
  ModulesController,
} from "./courses.controller.js"
import { CoursesService } from "./courses.service.js"

@Module({
  imports: [AuthzModule],
  controllers: [CoursesController, ModulesController, LessonsController],
  providers: [CoursesService],
})
export class CoursesModule {}
