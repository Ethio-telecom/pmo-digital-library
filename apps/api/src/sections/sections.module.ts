import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { SectionsController } from "./sections.controller.js"
import { SectionsService } from "./sections.service.js"

@Module({
  imports: [AuthzModule],
  controllers: [SectionsController],
  providers: [SectionsService],
  exports: [SectionsService],
})
export class SectionsModule {}
