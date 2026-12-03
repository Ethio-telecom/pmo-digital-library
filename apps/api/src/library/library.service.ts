import { AuthzService, an } from "@et/authz"
import {
  LIBRARY_ALLOWED_MIME,
  LIBRARY_DOCUMENT_MAX_BYTES,
  type LibraryCategoryInput,
  type LibraryCategoryListQuery,
  type LibraryCategoryUpdateInput,
  type LibraryDocumentAccessInput,
  type LibraryDocumentInput,
  type LibraryDocumentListQuery,
  type LibraryDocumentUpdateInput,
  type LibraryDocumentUploadUrlInput,
} from "@et/contracts"
import type { DatabaseTransaction } from "@et/db"
import {
  db,
  department,
  employee,
  libraryCategory,
  libraryDocument,
  libraryDocumentAccess,
  libraryDocumentDepartment,
  libraryDocumentEmployee,
  libraryDocumentSection,
  libraryDocumentTag,
  libraryDocumentVersion,
  organizationStorage,
  section,
  storagePendingUpload,
} from "@et/db"
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import {
  type AuditRecorder,
  auditChanges,
  InjectAudit,
} from "../common/audit.port.js"
import {
  dateFilter,
  escapeLike,
  type ListFilterRule,
  paginate,
  textFilter,
} from "../common/list-query.js"
import { env } from "../env.js"
import { apiError } from "../http/api-error.js"
import { assertOrganizationQuota } from "../media/media.service.js"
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

  async categoryPage(query: LibraryCategoryListQuery, conditions: SQL) {
    const filters: SQL[] = [conditions]
    if (query.search) {
      filters.push(ilike(libraryCategory.name, `%${escapeLike(query.search)}%`))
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
      () => db.select({ value: count() }).from(libraryCategory).where(where)
    )
  }

  async categoryOne(id: string, conditions: SQL) {
    const row = await db.query.libraryCategory.findFirst({
      where: and(conditions, eq(libraryCategory.id, id)),
    })
    if (!row) apiError(HttpStatus.NOT_FOUND, "Library category not found")
    return row
  }

  async documentPage(
    actorId: string,
    query: LibraryDocumentListQuery,
    conditions: SQL
  ) {
    const ability = await this.authz.abilityForUser(actorId)
    const accessWhere =
      ability.can("manage", "all") || ability.can("manage", "LibraryDocument")
        ? sql`true`
        : await this.employeeAccessWhere(actorId)
    const filters: SQL[] = [
      conditions,
      accessWhere,
      eq(libraryDocument.status, "published"),
      sql`(${libraryDocument.expirationDate} is null or ${libraryDocument.expirationDate} > now())`,
    ]
    if (query.search) {
      const like = `%${escapeLike(query.search)}%`
      filters.push(
        or(
          ilike(libraryDocument.title, like),
          ilike(libraryDocument.description, like),
          ilike(libraryDocument.author, like),
          sql`exists (select 1 from ${libraryDocumentTag} tag where tag.document_id = ${libraryDocument.id} and tag.tag ilike ${like})`,
          sql`exists (select 1 from ${libraryCategory} category where category.id = ${libraryDocument.categoryId} and category.name ilike ${like})`,
          sql`exists (select 1 from ${libraryCategory} subcategory where subcategory.id = ${libraryDocument.subcategoryId} and subcategory.name ilike ${like})`,
          sql`exists (select 1 from ${department} dept where dept.id = ${libraryDocument.issuingDepartmentId} and dept.name ilike ${like})`
        )!
      )
    }
    for (const rule of query.filter) {
      if (rule.field === "category" || rule.field === "subcategory") {
        const column =
          rule.field === "category"
            ? libraryDocument.categoryId
            : libraryDocument.subcategoryId
        const escaped = escapeLike(rule.value)
        const namePredicate =
          rule.operator === "equals"
            ? sql`lower(category.name) = ${rule.value.toLowerCase()}`
            : rule.operator === "startsWith"
              ? sql`category.name ilike ${`${escaped}%`}`
              : sql`category.name ilike ${`%${escaped}%`}`
        filters.push(
          rule.operator === "notContains"
            ? sql`not exists (select 1 from ${libraryCategory} category where category.id = ${column} and category.name ilike ${`%${escaped}%`})`
            : sql`exists (select 1 from ${libraryCategory} category where category.id = ${column} and ${namePredicate})`
        )
        continue
      }
      if (rule.field === "publicationDate") {
        filters.push(dateFilter(libraryDocument.publicationDate, rule))
      } else if (rule.field === "issuingDepartment") {
        const escaped = escapeLike(rule.value)
        const namePredicate =
          rule.operator === "equals"
            ? sql`lower(dept.name) = ${rule.value.toLowerCase()}`
            : rule.operator === "startsWith"
              ? sql`dept.name ilike ${`${escaped}%`}`
              : sql`dept.name ilike ${`%${escaped}%`}`
        filters.push(
          rule.operator === "notContains"
            ? sql`not exists (select 1 from ${department} dept where dept.id = ${libraryDocument.issuingDepartmentId} and dept.name ilike ${`%${escaped}%`})`
            : sql`exists (select 1 from ${department} dept where dept.id = ${libraryDocument.issuingDepartmentId} and ${namePredicate})`
        )
      } else if (rule.field === "title") {
        filters.push(textFilter(libraryDocument.title, rule))
      } else if (rule.field === "mimeType") {
        const escaped = escapeLike(rule.value)
        const mimePredicate =
          rule.operator === "equals"
            ? sql`lower(version.mime_type) = ${rule.value.toLowerCase()}`
            : rule.operator === "startsWith"
              ? sql`version.mime_type ilike ${`${escaped}%`}`
              : sql`version.mime_type ilike ${`%${escaped}%`}`
        filters.push(
          rule.operator === "notContains"
            ? sql`not exists (select 1 from ${libraryDocumentVersion} version where version.id = ${libraryDocument.currentVersionId} and version.mime_type ilike ${`%${escaped}%`})`
            : sql`exists (select 1 from ${libraryDocumentVersion} version where version.id = ${libraryDocument.currentVersionId} and ${mimePredicate})`
        )
      }
    }
    const where = and(...filters)
    const order = query.sort.direction === "asc" ? asc : desc
    const sortColumns = {
      title: libraryDocument.title,
      publicationDate: libraryDocument.publicationDate,
      createdAt: libraryDocument.createdAt,
    } as const
    return await paginate(
      query,
      async (window) =>
        (
          await db.query.libraryDocument.findMany({
            where,
            orderBy: [
              order(sortColumns[query.sort.field]),
              order(libraryDocument.id),
            ],
            with: { versions: true, tags: true },
            ...window,
          })
        ).map((row) =>
          ability.can("manage", "all") ||
          ability.can("manage", "LibraryDocument")
            ? this.serializeDocument(
                row,
                row.versions,
                row.tags.map((tag) => tag.tag)
              )
            : this.serializeEmployeeDocument(
                row,
                row.versions,
                row.tags.map((tag) => tag.tag)
              )
        ),
      () => db.select({ value: count() }).from(libraryDocument).where(where)
    )
  }

  async documentOne(actorId: string, id: string, conditions: SQL) {
    const ability = await this.authz.abilityForUser(actorId)
    const isAdministrator =
      ability.can("manage", "all") || ability.can("manage", "LibraryDocument")
    const accessWhere = isAdministrator
      ? sql`true`
      : await this.employeeAccessWhere(actorId)
    const row = await db.query.libraryDocument.findFirst({
      where: and(
        conditions,
        eq(libraryDocument.id, id),
        accessWhere,
        eq(libraryDocument.status, "published"),
        sql`(${libraryDocument.expirationDate} is null or ${libraryDocument.expirationDate} > now())`
      ),
      with: {
        category: true,
        subcategory: true,
        issuingDepartment: true,
        versions: true,
        tags: true,
      },
    })
    if (!row) apiError(HttpStatus.NOT_FOUND, "Library document not found")
    const policy = await db.query.libraryDocumentAccess.findFirst({
      where: eq(libraryDocumentAccess.documentId, id),
    })
    const { versions, tags, ...document } = row
    return {
      ...(isAdministrator
        ? this.serializeDocument(
            document,
            versions,
            tags.map((tag) => tag.tag)
          )
        : this.serializeEmployeeDocument(
            document,
            versions,
            tags.map((tag) => tag.tag)
          )),
      allowedActions: {
        view: policy?.canView ?? true,
        download: policy?.canDownload ?? true,
      },
    }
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
        if (!parent)
          apiError(HttpStatus.BAD_REQUEST, "Parent category not found")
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
          newValues: {
            name: row.name,
            parentId: row.parentId,
            status: row.status,
          },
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
      const [existing] = await tx
        .select()
        .from(libraryCategory)
        .where(and(conditions, eq(libraryCategory.id, id)))
        .limit(1)
        .for("update")
      if (!existing)
        apiError(HttpStatus.NOT_FOUND, "Library category not found")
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
        const [parent] = await tx
          .select()
          .from(libraryCategory)
          .where(eq(libraryCategory.id, parentId))
          .limit(1)
          .for("update")
        if (!parent)
          apiError(HttpStatus.BAD_REQUEST, "Parent category not found")
        let ancestorId: string | null = parentId
        const visited = new Set<string>()
        while (ancestorId) {
          if (ancestorId === id) {
            apiError(
              HttpStatus.BAD_REQUEST,
              "A category cannot be moved below its own descendant."
            )
          }
          if (visited.has(ancestorId)) {
            apiError(
              HttpStatus.BAD_REQUEST,
              "The category hierarchy contains a cycle."
            )
          }
          visited.add(ancestorId)
          const [ancestor] = await tx
            .select({ parentId: libraryCategory.parentId })
            .from(libraryCategory)
            .where(eq(libraryCategory.id, ancestorId))
            .limit(1)
          if (!ancestor) break
          ancestorId = ancestor.parentId
        }
      }

      if (parentId !== existing.parentId) {
        const conflictingDocument = await tx.query.libraryDocument.findFirst({
          columns: { id: true },
          where: and(
            eq(libraryDocument.subcategoryId, id),
            parentId
              ? ne(libraryDocument.categoryId, parentId)
              : sql`${libraryDocument.categoryId} is not null`
          ),
        })
        if (conflictingDocument) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "This category cannot be moved because documents use it as a subcategory."
          )
        }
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
          ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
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
    await this.authz.assert(actorId, "create", an("LibraryDocument", {}), [
      "objectKey",
      "fileName",
      "contentType",
      "sizeBytes",
    ])
    if (!LIBRARY_ALLOWED_MIME.includes(input.contentType)) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This document file type is not allowed."
      )
    }
    if (input.sizeBytes > LIBRARY_DOCUMENT_MAX_BYTES) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This document exceeds the maximum allowed size."
      )
    }
    const objectKey = `library-documents/${actorId}/${crypto.randomUUID()}`
    let uploadUrl = ""
    await db.transaction(async (tx) => {
      await assertOrganizationQuota(tx, input.sizeBytes)
      await tx
        .insert(storagePendingUpload)
        .values({ objectKey, sizeBytes: input.sizeBytes, actorId })
      uploadUrl = await this.storage.presignPut(objectKey, {
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
      })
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

  private serializeEmployeeDocument(
    document: typeof libraryDocument.$inferSelect & {
      category?: { id: string; name: string } | null
      subcategory?: { id: string; name: string } | null
      issuingDepartment?: { id: string; name: string } | null
    },
    versions: Array<typeof libraryDocumentVersion.$inferSelect>,
    tags: string[]
  ) {
    const {
      coverObjectKey: _coverObjectKey,
      category,
      subcategory,
      issuingDepartment,
      ...publicDocument
    } = document
    const currentVersion =
      versions.find((version) => version.id === document.currentVersionId) ??
      versions[0]
    return {
      ...publicDocument,
      ...(category !== undefined
        ? {
            category: category
              ? { id: category.id, name: category.name }
              : null,
          }
        : {}),
      ...(subcategory !== undefined
        ? {
            subcategory: subcategory
              ? { id: subcategory.id, name: subcategory.name }
              : null,
          }
        : {}),
      ...(issuingDepartment !== undefined
        ? {
            issuingDepartment: issuingDepartment
              ? { id: issuingDepartment.id, name: issuingDepartment.name }
              : null,
          }
        : {}),
      tags,
      versions: currentVersion
        ? [
            {
              id: currentVersion.id,
              documentId: currentVersion.documentId,
              versionNumber: currentVersion.versionNumber,
              fileName: currentVersion.fileName,
              mimeType: currentVersion.mimeType,
              sizeBytes: currentVersion.sizeBytes,
              uploadedAt: currentVersion.uploadedAt,
              changeDescription: currentVersion.changeDescription,
            },
          ]
        : [],
    }
  }

  private async employeeAccessWhere(actorId: string): Promise<SQL> {
    const ability = await this.authz.abilityForUser(actorId)
    if (ability.can("manage", "all")) return sql`true`

    const profile = await db.query.employee.findFirst({
      where: eq(employee.id, actorId),
      columns: { id: true, sectionId: true },
      with: {
        section: { columns: { departmentId: true } },
      },
    })
    if (!profile) return sql`false`

    const departmentId = profile.section?.departmentId
    return sql`
      exists (
        select 1 from ${libraryDocumentAccess} policy
        where policy.document_id = ${libraryDocument.id}
          and (policy.can_view = true or policy.can_download = true)
          and (
            policy.scope = 'all'
            or (policy.scope = 'employee' and exists (
              select 1 from ${libraryDocumentEmployee} target
              where target.document_id = ${libraryDocument.id}
                and target.employee_id = ${actorId}
            ))
            or (policy.scope = 'section' and exists (
              select 1 from ${libraryDocumentSection} target
              where target.document_id = ${libraryDocument.id}
                and target.section_id = ${profile.sectionId}
            ))
            or (policy.scope = 'department' and exists (
              select 1 from ${libraryDocumentDepartment} target
              where target.document_id = ${libraryDocument.id}
                and target.department_id = ${departmentId}
            ))
          )
      )
    `
  }

  private async validateAccessTargets(
    tx: DatabaseTransaction,
    input: LibraryDocumentAccessInput
  ) {
    const targetCount =
      input.scope === "department"
        ? input.departmentIds.length
        : input.scope === "section"
          ? input.sectionIds.length
          : input.scope === "employee"
            ? input.employeeIds.length
            : 0
    if (input.scope !== "all" && targetCount === 0) {
      apiError(HttpStatus.BAD_REQUEST, "Restricted access requires targets.")
    }
    for (const id of input.departmentIds) {
      if (
        !(await tx.query.department.findFirst({
          where: eq(department.id, id),
          columns: { id: true },
        }))
      ) {
        apiError(HttpStatus.BAD_REQUEST, "Access department not found")
      }
    }
    for (const id of input.sectionIds) {
      if (
        !(await tx.query.section.findFirst({
          where: eq(section.id, id),
          columns: { id: true },
        }))
      ) {
        apiError(HttpStatus.BAD_REQUEST, "Access section not found")
      }
    }
    for (const id of input.employeeIds) {
      if (
        !(await tx.query.employee.findFirst({
          where: eq(employee.id, id),
          columns: { id: true },
        }))
      ) {
        apiError(HttpStatus.BAD_REQUEST, "Access employee not found")
      }
    }
  }

  private async replaceAccessPolicy(
    tx: DatabaseTransaction,
    documentId: string,
    input: LibraryDocumentAccessInput
  ) {
    await this.validateAccessTargets(tx, input)
    await tx
      .delete(libraryDocumentAccess)
      .where(eq(libraryDocumentAccess.documentId, documentId))
    await tx
      .delete(libraryDocumentDepartment)
      .where(eq(libraryDocumentDepartment.documentId, documentId))
    await tx
      .delete(libraryDocumentSection)
      .where(eq(libraryDocumentSection.documentId, documentId))
    await tx
      .delete(libraryDocumentEmployee)
      .where(eq(libraryDocumentEmployee.documentId, documentId))
    await tx.insert(libraryDocumentAccess).values({
      id: crypto.randomUUID(),
      documentId,
      scope: input.scope,
      canView: input.canView,
      canDownload: input.canDownload,
    })
    for (const departmentId of [...new Set(input.departmentIds)]) {
      await tx.insert(libraryDocumentDepartment).values({
        id: crypto.randomUUID(),
        documentId,
        departmentId,
      })
    }
    for (const sectionId of [...new Set(input.sectionIds)]) {
      await tx.insert(libraryDocumentSection).values({
        id: crypto.randomUUID(),
        documentId,
        sectionId,
      })
    }
    for (const employeeId of [...new Set(input.employeeIds)]) {
      await tx.insert(libraryDocumentEmployee).values({
        id: crypto.randomUUID(),
        documentId,
        employeeId,
      })
    }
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
      if (input.access) {
        await this.validateAccessTargets(tx, input.access)
      }

      if (!input.objectKey.startsWith(`library-documents/${actorId}/`)) {
        apiError(HttpStatus.BAD_REQUEST, "Invalid upload object key.")
      }
      const [reservation] = await tx
        .select()
        .from(storagePendingUpload)
        .where(eq(storagePendingUpload.objectKey, input.objectKey))
        .limit(1)
        .for("update")
      if (!reservation || reservation.actorId !== actorId) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "This upload has not been reserved by the current administrator."
        )
      }
      const duplicateObject = await tx.query.libraryDocumentVersion.findFirst({
        columns: { id: true },
        where: eq(libraryDocumentVersion.objectKey, input.objectKey),
      })
      if (duplicateObject) {
        apiError(HttpStatus.BAD_REQUEST, "This file is already attached.")
      }
      const info = await this.storage.headObject(input.objectKey)
      if (!info) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "The uploaded file could not be found."
        )
      }
      if (
        !info.contentType ||
        !LIBRARY_ALLOWED_MIME.includes(
          info.contentType as (typeof LIBRARY_ALLOWED_MIME)[number]
        )
      ) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "This document file type is not allowed."
        )
      }
      const size = info.sizeBytes ?? 0
      if (size < 1 || size > LIBRARY_DOCUMENT_MAX_BYTES) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "The uploaded document size is invalid."
        )
      }
      if (reservation.sizeBytes !== size) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "The uploaded file size does not match the upload reservation."
        )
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
          publishedAt: null,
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
        apiError(
          HttpStatus.INTERNAL_SERVER_ERROR,
          "Unable to create document version"
        )
      }
      for (const tag of [
        ...new Set(input.tags.map((value) => value.toLowerCase())),
      ]) {
        await tx.insert(libraryDocumentTag).values({
          id: crypto.randomUUID(),
          documentId,
          tag,
        })
      }
      await this.replaceAccessPolicy(
        tx,
        documentId,
        input.access ?? {
          scope: "all",
          canView: true,
          canDownload: true,
          departmentIds: [],
          sectionIds: [],
          employeeIds: [],
        }
      )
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
          newValues: {
            title: row.title,
            description: row.description,
            categoryId: row.categoryId,
            subcategoryId: row.subcategoryId,
            author: row.author,
            issuingDepartmentId: row.issuingDepartmentId,
            publicationDate: row.publicationDate,
            language: row.language,
            coverObjectKey: row.coverObjectKey,
            status: row.status,
            isFeatured: row.isFeatured,
            isImportant: row.isImportant,
            expirationDate: row.expirationDate,
            tags: input.tags,
            versionId,
          },
        },
        tx
      )
      return this.serializeDocument(row, [version], input.tags)
    })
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
      if (!existing)
        apiError(HttpStatus.NOT_FOUND, "Library document not found")
      await this.authz.assert(
        actorId,
        "update",
        an("LibraryDocument", existing),
        Object.keys(input)
      )

      const effectiveCategoryId = input.categoryId ?? existing.categoryId
      const effectiveCategory = await tx.query.libraryCategory.findFirst({
        where: and(
          eq(libraryCategory.id, effectiveCategoryId),
          eq(libraryCategory.status, "active")
        ),
      })
      if (!effectiveCategory) {
        apiError(HttpStatus.BAD_REQUEST, "Category not found or archived")
      }
      const effectiveSubcategoryId =
        input.subcategoryId !== undefined
          ? input.subcategoryId
          : existing.subcategoryId
      if (effectiveSubcategoryId) {
        const subcategory = await tx.query.libraryCategory.findFirst({
          where: and(
            eq(libraryCategory.id, effectiveSubcategoryId),
            eq(libraryCategory.status, "active")
          ),
        })
        if (!subcategory) {
          apiError(HttpStatus.BAD_REQUEST, "Subcategory not found or archived")
        }
        if (subcategory.parentId !== effectiveCategoryId) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "Subcategory must belong to the selected category."
          )
        }
      }
      if (
        input.issuingDepartmentId !== undefined &&
        input.issuingDepartmentId
      ) {
        const issuing = await tx.query.department.findFirst({
          where: eq(department.id, input.issuingDepartmentId),
        })
        if (!issuing) {
          apiError(HttpStatus.BAD_REQUEST, "Issuing department not found")
        }
      }

      const existingTags = await tx.query.libraryDocumentTag.findMany({
        columns: { tag: true },
        where: eq(libraryDocumentTag.documentId, id),
      })

      const documentChanges = {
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
      }
      let row = existing
      if (Object.keys(documentChanges).length > 0) {
        const [updated] = await tx
          .update(libraryDocument)
          .set(documentChanges)
          .where(eq(libraryDocument.id, id))
          .returning()
        if (!updated)
          apiError(HttpStatus.NOT_FOUND, "Library document not found")
        row = updated
      }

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
      if (input.access) {
        await this.replaceAccessPolicy(tx, id, input.access)
      }
      const changes = auditChanges(
        {
          title: existing.title,
          description: existing.description,
          categoryId: existing.categoryId,
          subcategoryId: existing.subcategoryId,
          author: existing.author,
          issuingDepartmentId: existing.issuingDepartmentId,
          publicationDate: existing.publicationDate,
          language: existing.language,
          isFeatured: existing.isFeatured,
          isImportant: existing.isImportant,
          expirationDate: existing.expirationDate,
          tags: existingTags.map((tag) => tag.tag).sort(),
          status: existing.status,
        },
        {
          title: row.title,
          description: row.description,
          categoryId: row.categoryId,
          subcategoryId: row.subcategoryId,
          author: row.author,
          issuingDepartmentId: row.issuingDepartmentId,
          publicationDate: row.publicationDate,
          language: row.language,
          isFeatured: row.isFeatured,
          isImportant: row.isImportant,
          expirationDate: row.expirationDate,
          tags: input.tags
            ? [
                ...new Set(input.tags.map((value) => value.toLowerCase())),
              ].sort()
            : existingTags.map((tag) => tag.tag).sort(),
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

  private async transitionDocument(
    actorId: string,
    id: string,
    conditions: SQL,
    acceptedStatuses: readonly string[],
    nextStatus: "published" | "unpublished" | "archived",
    action: string
  ) {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(libraryDocument)
        .where(and(conditions, eq(libraryDocument.id, id)))
        .limit(1)
        .for("update")
      if (!existing)
        apiError(HttpStatus.NOT_FOUND, "Library document not found")
      await this.authz.assert(
        actorId,
        "update",
        an("LibraryDocument", existing),
        ["status"]
      )
      if (!acceptedStatuses.includes(existing.status as never)) {
        apiError(
          HttpStatus.BAD_REQUEST,
          `Document cannot transition from ${existing.status} to ${nextStatus}.`
        )
      }
      if (nextStatus === "published") {
        if (
          existing.expirationDate &&
          existing.expirationDate.getTime() <= Date.now()
        ) {
          apiError(
            HttpStatus.BAD_REQUEST,
            "An expired document cannot be published."
          )
        }
        const category = await tx.query.libraryCategory.findFirst({
          where: and(
            eq(libraryCategory.id, existing.categoryId),
            eq(libraryCategory.status, "active")
          ),
        })
        if (!category)
          apiError(HttpStatus.BAD_REQUEST, "Category not found or archived")
        if (existing.subcategoryId) {
          const subcategory = await tx.query.libraryCategory.findFirst({
            where: and(
              eq(libraryCategory.id, existing.subcategoryId),
              eq(libraryCategory.status, "active")
            ),
          })
          if (!subcategory || subcategory.parentId !== existing.categoryId) {
            apiError(
              HttpStatus.BAD_REQUEST,
              "Subcategory must belong to an active selected category."
            )
          }
        }
        if (existing.issuingDepartmentId) {
          const issuing = await tx.query.department.findFirst({
            where: eq(department.id, existing.issuingDepartmentId),
          })
          if (!issuing) {
            apiError(HttpStatus.BAD_REQUEST, "Issuing department not found")
          }
        }
      }
      const [row] = await tx
        .update(libraryDocument)
        .set({
          status: nextStatus,
          ...(nextStatus === "published" ? { publishedAt: new Date() } : {}),
        })
        .where(
          and(
            eq(libraryDocument.id, id),
            eq(libraryDocument.status, existing.status)
          )
        )
        .returning()
      if (!row) {
        apiError(
          HttpStatus.CONFLICT,
          "Document state changed during this request."
        )
      }
      await this.audit?.record(
        {
          actorId,
          actorType: "USER",
          action,
          resourceType: "library_document",
          resourceId: id,
          oldValues: { status: existing.status },
          newValues: { status: nextStatus },
        },
        tx
      )
      return row
    })
  }

  async publishDocument(actorId: string, id: string, conditions: SQL) {
    return this.transitionDocument(
      actorId,
      id,
      conditions,
      ["draft", "unpublished"],
      "published",
      "LIBRARY_DOCUMENT_PUBLISHED"
    )
  }

  async unpublishDocument(actorId: string, id: string, conditions: SQL) {
    return this.transitionDocument(
      actorId,
      id,
      conditions,
      ["published"],
      "unpublished",
      "LIBRARY_DOCUMENT_UNPUBLISHED"
    )
  }

  async archiveDocument(actorId: string, id: string, conditions: SQL) {
    return this.transitionDocument(
      actorId,
      id,
      conditions,
      ["draft", "published", "unpublished"],
      "archived",
      "LIBRARY_DOCUMENT_ARCHIVED"
    )
  }

  async restoreDocument(actorId: string, id: string, conditions: SQL) {
    return this.transitionDocument(
      actorId,
      id,
      conditions,
      ["archived"],
      "unpublished",
      "LIBRARY_DOCUMENT_RESTORED"
    )
  }
}
