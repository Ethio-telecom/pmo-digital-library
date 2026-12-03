import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { StorageModule } from "../media/storage.module.js"
import {
  LibraryCategoriesController,
  LibraryDocumentsController,
} from "./library.controller.js"
import { LibraryService } from "./library.service.js"

@Module({
  imports: [AuthzModule, StorageModule],
  controllers: [LibraryCategoriesController, LibraryDocumentsController],
  providers: [LibraryService],
})
export class LibraryModule {}
