import { AuthzService, an } from "@et/authz"
import {
  LIBRARY_ALLOWED_MIME,
  LIBRARY_DOCUMENT_MAX_BYTES,
  type LibraryCategoryInput,
  type LibraryCategoryListQuery,
  type LibraryCategoryUpdateInput,
  type LibraryDocumentInput,
  type LibraryDocumentUpdateInput,
  type LibraryDocumentUploadUrlInput,
} from "@et/contracts"
import {
  db,
  department,
  libraryCategory,
  libraryDocument,
  libraryDocumentTag,
  libraryDocumentVersion,
  organizationStorage,
  storagePendingUpload,
} from "@et/db"
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
import { and, asc, count, desc, eq, ilike, ne, sql, type SQL } from "drizzle-orm"
import {
  auditChanges,
  type AuditRecorder,
  InjectAudit,
} from "../common/audit.port.js"
import {
  dateFilter,
  escapeLike,
  paginate,
  textFilter,
  type ListFilterRule,
} from "../common/list-query.js"
import { env } from "../env.js"
import { apiError } from "../http/api-error.js"
import { STORAGE, type StoragePort } from "../media/storage.js"

const DEFAULT_ORG_ID = "default"

const categorySortColumns = {
  name: libraryCategory.name,
  createdAt: libraryCategory.createdAt,
} as const

function categoryFilter(rule: ListFilterRule): SQL {
  if (rule.field === "createdAt") {
    return dateFilter(libraryCategory.createdAt, rule)
  }
  if (rule.field === "status") {
    return textFilter(libraryCategory.status, rule)
  }
  return textFilter(libraryCategory.name, rule)
}

@Injectable()
export class LibraryService {
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(STORAGE) private readonly storage: StoragePort,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  private async quotaBytes(): Promise<number> {
    const row = await db.query.organizationStorage.findFirst({
      columns: { quotaBytes: true },
      where: eq(organizationStorage.id, DEFAULT_ORG_ID),
    })
    return row?.quotaBytes ?? env.STORAGE_QUOTA_BYTES
  }

  private async assertQuota(additionalBytes: number) {
    const [usage, quota] = await Promise.all([
      db
        .select({
          value: sql<number>`(
            coalesce((select sum(${libraryDocumentVersion.sizeBytes}) from ${libraryDocumentVersion}), 0)
            + coalesce((select sum(${storagePendingUpload.sizeBytes}) from ${storagePendingUpload}), 0)
          )`,
        })
        .from(sql`(select 1) as one`)
        .then((rows) => Number(rows[0]?.value ?? 0)),
      this.quotaBytes(),
    ])
    if (usage + additionalBytes > quota) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This upload would exceed the organization's storage quota."
      )
    }
  }

  async categoryPage(query: LibraryCategoryListQuery, conditions: SQL) {
    const filters: SQL[] = [conditions]
    if (query.search) {
      filters.push(
        ilike(libraryCategory.name, `%${escapeLike(query.search)}%`)
      )
    }
    filters.push(...query.filter.map(categoryFilter))
    const where = and(...filters)
    const order = query.sort.direction === "asc" ? asc : desc

    return await paginate(
      query,
      async (window) =>
        db.query.libraryCategory.findMany({
          where,
          orderBy: [
            order(categorySortColumns[query.sort.field]),
            order(libraryCategory.id),
          ],
          ...window,
        }),
      () =>
        db
          .select({ value: count() })
          .from(libraryCategory)
          .where(where)
    )
  }

  async categoryOne(id: string, conditions: SQL) {
    const row = await db.query.libraryCategory.findFirst({
      where: and(conditions, eq(libraryCategory.id, id)),
    })
    if (!row) apiError(HttpStatus.NOT_FOUND, "Library category not found")
    return row
  }

  async createCategory(actorId: string, input: LibraryCategoryInput) {
    const candidate = {
      id: crypto.randomUUID(),
      name: input.name,
      description: input.description ?? null,
      parentId: input.parentId ?? null,
      status: input.status,
    }
    await this.authz.assert(
      actorId,
      "create",
      an("LibraryCategory", candidate),
      Object.keys(input)
    )

    return await db.transaction(async (tx) => {
      if (candidate.parentId) {
        const parent = await tx.query.libraryCategory.findFirst({
          where: eq(libraryCategory.id, candidate.parentId),
        })
        if (!parent) apiError(HttpStatus.BAD_REQUEST, "Parent category not found")
      }
      const duplicate = await tx.query.libraryCategory.findFirst({
        where: and(
          eq(libraryCategory.name, candidate.name),
          candidate.parentId
            ? eq(libraryCategory.parentId, candidate.parentId)
            : sql`${libraryCategory.parentId} is null`
        ),
      })
      if (duplicate) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "A category with this name already exists at this level."
        )
      }
      const [row] = await tx
        .insert(libraryCategory)
        .values(candidate)
        .returning()
      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create category")
      }
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "LIBRARY_CATEGORY_CREATED",
          resourceType: "library_category",
          resourceId: row.id,
          newValues: { name: row.name, parentId: row.parentId, status: row.status },
        },
        tx
      )
      return row
    })
  }

  async updateCategory(
    actorId: string,
    id: string,
    input: LibraryCategoryUpdateInput,
    conditions: SQL
  ) {
    return await db.transaction(async (tx) => {
      const existing = await tx.query.libraryCategory.findFirst({
        where: and(conditions, eq(libraryCategory.id, id)),
      })
      if (!existing) apiError(HttpStatus.NOT_FOUND, "Library category not found")
      await this.authz.assert(
        actorId,
        "update",
        an("LibraryCategory", existing),
        Object.keys(input)
      )

      const parentId =
        input.parentId !== undefined ? input.parentId : existing.parentId
      if (parentId === id) {
        apiError(HttpStatus.BAD_REQUEST, "A category cannot be its own parent.")
      }
      if (parentId) {
        const parent = await tx.query.libraryCategory.findFirst({
          where: eq(libraryCategory.id, parentId),
        })
        if (!parent) apiError(HttpStatus.BAD_REQUEST, "Parent category not found")
      }

      const name = input.name ?? existing.name
      const duplicate = await tx.query.libraryCategory.findFirst({
        where: and(
          eq(libraryCategory.name, name),
          ne(libraryCategory.id, id),
          parentId
            ? eq(libraryCategory.parentId, parentId)
            : sql`${libraryCategory.parentId} is null`
        ),
      })
      if (duplicate) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "A category with this name already exists at this level."
        )
      }

      const [row] = await tx
        .update(libraryCategory)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.parentId !== undefined
            ? { parentId: input.parentId }
            : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        })
        .where(eq(libraryCategory.id, id))
        .returning()
      if (!row) apiError(HttpStatus.NOT_FOUND, "Library category not found")

      const changes = auditChanges(
        {
          name: existing.name,
          description: existing.description,
          parentId: existing.parentId,
          status: existing.status,
        },
        {
          name: row.name,
          description: row.description,
          parentId: row.parentId,
          status: row.status,
        }
      )
      if (changes) {
        await this.audit?.record(
          {
            actorId,
            actorType: "USER",
            action: "LIBRARY_CATEGORY_UPDATED",
            resourceType: "library_category",
            resourceId: row.id,
            ...changes,
          },
          tx
        )
      }
      return row
    })
  }

  async documentUploadUrl(
    actorId: string,
    input: LibraryDocumentUploadUrlInput
  ) {
    await this.authz.assert(
      actorId,
      "create",
      an("LibraryDocument", {}),
      ["objectKey", "fileName", "contentType", "sizeBytes"]
    )
    if (!LIBRARY_ALLOWED_MIME.includes(input.contentType)) {
      apiError(HttpStatus.BAD_REQUEST, "This document file type is not allowed.")
    }
    if (input.sizeBytes > LIBRARY_DOCUMENT_MAX_BYTES) {
      apiError(HttpStatus.BAD_REQUEST, "This document exceeds the maximum allowed size.")
    }
    await this.assertQuota(input.sizeBytes)
    const objectKey = `library-documents/${actorId}/${crypto.randomUUID()}`
    await db
      .insert(storagePendingUpload)
      .values({ objectKey, sizeBytes: input.sizeBytes, actorId })
      .onConflictDoUpdate({
        target: storagePendingUpload.objectKey,
        set: { sizeBytes: input.sizeBytes, actorId },
      })
    const uploadUrl = await this.storage.presignPut(objectKey, {
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    })
    return {
      uploadUrl,
      objectKey,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    }
  }

  private serializeDocument(
    document: typeof libraryDocument.$inferSelect,
    versions: Array<typeof libraryDocumentVersion.$inferSelect>,
    tags: string[]
  ) {
    return { ...document, tags, versions }
  }

  private async loadDocument(id: string) {
    const row = await db.query.libraryDocument.findFirst({
      where: eq(libraryDocument.id, id),
    })
    if (!row) apiError(HttpStatus.NOT_FOUND, "Library document not found")
    return row
  }

  async createDocument(actorId: string, input: LibraryDocumentInput) {
    await this.authz.assert(
      actorId,
      "create",
      an("LibraryDocument", input),
      Object.keys(input)
    )

    return await db.transaction(async (tx) => {
      const category = await tx.query.libraryCategory.findFirst({
        where: and(
          eq(libraryCategory.id, input.categoryId),
          eq(libraryCategory.status, "active")
        ),
      })
      if (!category) apiError(HttpStatus.BAD_REQUEST, "Category not found")

      if (input.subcategoryId) {
        const subcategory = await tx.query.libraryCategory.findFirst({
          where: and(
            eq(libraryCategory.id, input.subcategoryId),
            eq(libraryCategory.status, "active")
          ),
        })
        if (!subcategory) {
          apiError(HttpStatus.BAD_REQUEST, "Subcategory not found")
        }
        if (subcategory.parentId !== input.categoryId) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "Subcategory must belong to the selected category."
          )
        }
      }

      if (input.issuingDepartmentId) {
        const issuing = await tx.query.department.findFirst({
          where: eq(department.id, input.issuingDepartmentId),
        })
        if (!issuing) {
          apiError(HttpStatus.BAD_REQUEST, "Issuing department not found")
        }
      }

      if (!input.objectKey.startsWith(`library-documents/${actorId}/`)) {
        apiError(HttpStatus.BAD_REQUEST, "Invalid upload object key.")
      }
      const info = await this.storage.headObject(input.objectKey)
      if (!info) {
        apiError(HttpStatus.BAD_REQUEST, "The uploaded file could not be found.")
      }
      if (!info.contentType || !LIBRARY_ALLOWED_MIME.includes(info.contentType as (typeof LIBRARY_ALLOWED_MIME)[number])) {
        apiError(HttpStatus.BAD_REQUEST, "This document file type is not allowed.")
      }
      const size = info.sizeBytes ?? 0
      if (size < 1 || size > LIBRARY_DOCUMENT_MAX_BYTES) {
        apiError(HttpStatus.BAD_REQUEST, "The uploaded document size is invalid.")
      }

      const documentId = crypto.randomUUID()
      const versionId = crypto.randomUUID()
      const publicationDate = input.publicationDate
        ? new Date(input.publicationDate)
        : null
      const expirationDate = input.expirationDate
        ? new Date(input.expirationDate)
        : null
      const [row] = await tx
        .insert(libraryDocument)
        .values({
          id: documentId,
          title: input.title,
          description: input.description ?? null,
          categoryId: input.categoryId,
          subcategoryId: input.subcategoryId ?? null,
          author: input.author ?? null,
          issuingDepartmentId: input.issuingDepartmentId ?? null,
          publicationDate,
          language: input.language ?? null,
          coverObjectKey: input.coverObjectKey ?? null,
          status: input.status,
          isFeatured: input.isFeatured,
          isImportant: input.isImportant,
          currentVersionId: versionId,
          publishedAt: input.status === "published" ? new Date() : null,
          expirationDate,
          createdBy: actorId,
        })
        .returning()
      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create document")
      }
      const [version] = await tx
        .insert(libraryDocumentVersion)
        .values({
          id: versionId,
          documentId,
          versionNumber: "1",
          objectKey: input.objectKey,
          fileName: input.fileName,
          mimeType: info.contentType!,
          sizeBytes: size,
          uploadedBy: actorId,
        })
        .returning()
      if (!version) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create document version")
      }
      for (const tag of [...new Set(input.tags.map((value) => value.toLowerCase()))]) {
        await tx.insert(libraryDocumentTag).values({
          id: crypto.randomUUID(),
          documentId,
          tag,
        })
      }
      await tx
        .delete(storagePendingUpload)
        .where(eq(storagePendingUpload.objectKey, input.objectKey))
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "LIBRARY_DOCUMENT_CREATED",
          resourceType: "library_document",
          resourceId: documentId,
          newValues: { status: row.status, versionId, title: row.title },
        },
        tx
      )
      return this.serializeDocument(row, [version], input.tags)
    })
  }

  private async documentForUpdate(
    actorId: string,
    id: string,
    conditions: SQL
  ) {
    const row = await db.query.libraryDocument.findFirst({
      where: and(conditions, eq(libraryDocument.id, id)),
    })
    if (!row) apiError(HttpStatus.NOT_FOUND, "Library document not found")
    await this.authz.assert(
      actorId,
      "update",
      an("LibraryDocument", row),
      ["id"]
    )
    return row
  }

  async updateDocument(
    actorId: string,
    id: string,
    input: LibraryDocumentUpdateInput,
    conditions: SQL
  ) {
    return await db.transaction(async (tx) => {
      const existing = await tx.query.libraryDocument.findFirst({
        where: and(conditions, eq(libraryDocument.id, id)),
      })
      if (!existing) apiError(HttpStatus.NOT_FOUND, "Library document not found")
      await this.authz.assert(
        actorId,
        "update",
        an("LibraryDocument", existing),
        Object.keys(input)
      )

      if (input.categoryId) {
        const category = await tx.query.libraryCategory.findFirst({
          where: and(
            eq(libraryCategory.id, input.categoryId),
            eq(libraryCategory.status, "active")
          ),
        })
        if (!category) apiError(HttpStatus.BAD_REQUEST, "Category not found")
      }
      if (input.subcategoryId) {
        const subcategory = await tx.query.libraryCategory.findFirst({
          where: eq(libraryCategory.id, input.subcategoryId),
        })
        if (!subcategory) {
          apiError(HttpStatus.BAD_REQUEST, "Subcategory not found")
        }
        const categoryId = input.categoryId ?? existing.categoryId
        if (subcategory.parentId !== categoryId) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "Subcategory must belong to the selected category."
          )
        }
      }

      const [row] = await tx
        .update(libraryDocument)
        .set({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.categoryId !== undefined
            ? { categoryId: input.categoryId }
            : {}),
          ...(input.subcategoryId !== undefined
            ? { subcategoryId: input.subcategoryId }
            : {}),
          ...(input.author !== undefined ? { author: input.author } : {}),
          ...(input.issuingDepartmentId !== undefined
            ? { issuingDepartmentId: input.issuingDepartmentId }
            : {}),
          ...(input.publicationDate !== undefined
            ? {
                publicationDate: input.publicationDate
                  ? new Date(input.publicationDate)
                  : null,
              }
            : {}),
          ...(input.language !== undefined ? { language: input.language } : {}),
          ...(input.isFeatured !== undefined
            ? { isFeatured: input.isFeatured }
            : {}),
          ...(input.isImportant !== undefined
            ? { isImportant: input.isImportant }
            : {}),
          ...(input.expirationDate !== undefined
            ? {
                expirationDate: input.expirationDate
                  ? new Date(input.expirationDate)
                  : null,
              }
            : {}),
        })
        .where(eq(libraryDocument.id, id))
        .returning()
      if (!row) apiError(HttpStatus.NOT_FOUND, "Library document not found")

      if (input.tags !== undefined) {
        await tx
          .delete(libraryDocumentTag)
          .where(eq(libraryDocumentTag.documentId, id))
        for (const tag of [
          ...new Set(input.tags.map((value) => value.toLowerCase())),
        ]) {
          await tx.insert(libraryDocumentTag).values({
            id: crypto.randomUUID(),
            documentId: id,
            tag,
          })
        }
      }
      const changes = auditChanges(
        {
          title: existing.title,
          description: existing.description,
          categoryId: existing.categoryId,
          subcategoryId: existing.subcategoryId,
          status: existing.status,
        },
        {
          title: row.title,
          description: row.description,
          categoryId: row.categoryId,
          subcategoryId: row.subcategoryId,
          status: row.status,
        }
      )
      if (changes) {
        await this.audit?.record(
          {
            actorId,
            actorType: "USER",
            action: "LIBRARY_DOCUMENT_UPDATED",
            resourceType: "library_document",
            resourceId: row.id,
            ...changes,
          },
          tx
        )
      }
      const versions = await tx.query.libraryDocumentVersion.findMany({
        where: eq(libraryDocumentVersion.documentId, id),
      })
      const tags = await tx.query.libraryDocumentTag.findMany({
        where: eq(libraryDocumentTag.documentId, id),
      })
      return this.serializeDocument(
        row,
        versions,
        tags.map((tag) => tag.tag)
      )
    })
  }

  async publishDocument(actorId: string, id: string, conditions: SQL) {
    const existing = await this.documentForUpdate(actorId, id, conditions)
    if (existing.status !== "draft" && existing.status !== "unpublished") {
      apiError(
        HttpStatus.BAD_REQUEST,
        "Only draft or unpublished documents can be published."
      )
    }
    const row = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(libraryDocument)
        .set({ status: "published", publishedAt: new Date() })
        .where(eq(libraryDocument.id, id))
        .returning()
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "LIBRARY_DOCUMENT_PUBLISHED",
          resourceType: "library_document",
          resourceId: id,
          oldValues: { status: existing.status },
          newValues: { status: "published" },
        },
        tx
      )
      return updated
    })
    return row
  }

  async unpublishDocument(actorId: string, id: string, conditions: SQL) {
    const existing = await this.documentForUpdate(actorId, id, conditions)
    if (existing.status !== "published") {
      apiError(HttpStatus.BAD_REQUEST, "Only published documents can be unpublished.")
    }
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .update(libraryDocument)
        .set({ status: "unpublished" })
        .where(eq(libraryDocument.id, id))
        .returning()
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "LIBRARY_DOCUMENT_UNPUBLISHED",
          resourceType: "library_document",
          resourceId: id,
          oldValues: { status: "published" },
          newValues: { status: "unpublished" },
        },
        tx
      )
      return row
    })
  }

  async archiveDocument(actorId: string, id: string, conditions: SQL) {
    const existing = await this.documentForUpdate(actorId, id, conditions)
    if (existing.status === "archived") {
      apiError(HttpStatus.BAD_REQUEST, "Document is already archived.")
    }
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .update(libraryDocument)
        .set({ status: "archived" })
        .where(eq(libraryDocument.id, id))
        .returning()
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "LIBRARY_DOCUMENT_ARCHIVED",
          resourceType: "library_document",
          resourceId: id,
          oldValues: { status: existing.status },
          newValues: { status: "archived" },
        },
        tx
      )
      return row
    })
  }

  async restoreDocument(actorId: string, id: string, conditions: SQL) {
    const existing = await this.documentForUpdate(actorId, id, conditions)
    if (existing.status !== "archived") {
      apiError(HttpStatus.BAD_REQUEST, "Only archived documents can be restored.")
    }
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .update(libraryDocument)
        .set({ status: "unpublished" })
        .where(eq(libraryDocument.id, id))
        .returning()
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action: "LIBRARY_DOCUMENT_RESTORED",
          resourceType: "library_document",
          resourceId: id,
          oldValues: { status: "archived" },
          newValues: { status: "unpublished" },
        },
        tx
      )
      return row
    })
  }
}
