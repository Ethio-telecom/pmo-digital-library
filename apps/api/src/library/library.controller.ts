import { Conditions, UsePermision } from "@et/authz"
import {
  type LibraryCategoryInput,
  type LibraryCategoryListQuery,
  type LibraryCategoryUpdateInput,
  type LibraryDocumentInput,
  type LibraryDocumentAccessInput,
  type LibraryDocumentListQuery,
  type LibraryDocumentUpdateInput,
  type LibraryDocumentUploadUrlInput,
  libraryCategoryInputSchema,
  libraryCategoryListQuerySchema,
  libraryCategoryUpdateInputSchema,
  libraryDocumentInputSchema,
  libraryDocumentAccessInputSchema,
  libraryDocumentListQuerySchema,
  libraryDocumentUpdateInputSchema,
  libraryDocumentUploadUrlInputSchema,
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
import { LibraryService } from "./library.service.js"

@Controller("library/categories")
export class LibraryCategoriesController {
  constructor(
    @Inject(LibraryService) private readonly library: LibraryService
  ) {}

  @Get()
  @UsePermision("read", "LibraryCategory")
  list(
    @Query({ schema: libraryCategoryListQuerySchema })
    query: LibraryCategoryListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.library.categoryPage(query, conditions)
  }

  @Get(":id")
  @UsePermision("read", "LibraryCategory")
  findOne(@Param("id") id: string, @Conditions() conditions: SQL) {
    return this.library.categoryOne(id, conditions)
  }

  @Post()
  @UsePermision("create", "LibraryCategory")
  create(
    @Session() session: UserSession,
    @Body({ schema: libraryCategoryInputSchema }) body: LibraryCategoryInput
  ) {
    return this.library.createCategory(session.user.id, body)
  }

  @Patch(":id")
  @UsePermision("update", "LibraryCategory")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: libraryCategoryUpdateInputSchema })
    body: LibraryCategoryUpdateInput,
    @Conditions() conditions: SQL
  ) {
    return this.library.updateCategory(session.user.id, id, body, conditions)
  }
}

@Controller("library/documents")
export class LibraryDocumentsController {
  constructor(
    @Inject(LibraryService) private readonly library: LibraryService
  ) {}

  @Get()
  @UsePermision("read", "LibraryDocument")
  list(
    @Session() session: UserSession,
    @Query({ schema: libraryDocumentListQuerySchema })
    query: LibraryDocumentListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.library.documentPage(session.user.id, query, conditions)
  }

  @Get(":id")
  @UsePermision("read", "LibraryDocument")
  findOne(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.library.documentOne(session.user.id, id, conditions)
  }

  @Post("upload-url")
  @UsePermision("create", "LibraryDocument")
  uploadUrl(
    @Session() session: UserSession,
    @Body({ schema: libraryDocumentUploadUrlInputSchema })
    body: LibraryDocumentUploadUrlInput
  ) {
    return this.library.documentUploadUrl(session.user.id, body)
  }

  @Post()
  @UsePermision("create", "LibraryDocument")
  create(
    @Session() session: UserSession,
    @Body({ schema: libraryDocumentInputSchema }) body: LibraryDocumentInput
  ) {
    return this.library.createDocument(session.user.id, body)
  }

  @Patch(":id")
  @UsePermision("update", "LibraryDocument")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: libraryDocumentUpdateInputSchema })
    body: LibraryDocumentUpdateInput,
    @Conditions() conditions: SQL
  ) {
    return this.library.updateDocument(session.user.id, id, body, conditions)
  }

  @Post(":id/publish")
  @UsePermision("update", "LibraryDocument")
  publish(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.library.publishDocument(session.user.id, id, conditions)
  }

  @Post(":id/unpublish")
  @UsePermision("update", "LibraryDocument")
  unpublish(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.library.unpublishDocument(session.user.id, id, conditions)
  }

  @Post(":id/archive")
  @UsePermision("update", "LibraryDocument")
  archive(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.library.archiveDocument(session.user.id, id, conditions)
  }

  @Post(":id/restore")
  @UsePermision("update", "LibraryDocument")
  restore(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.library.restoreDocument(session.user.id, id, conditions)
  }
}
