import { AuthzService, an } from "@et/authz"
import type {
  CertificateListQuery,
  CertificateLogoUploadUrlInput,
  CertificateTemplateInput,
} from "@et/contracts"
import {
  CERTIFICATE_LOGO_ALLOWED_MIME,
  CERTIFICATE_LOGO_MAX_BYTES,
  CERTIFICATE_STATUS_LABELS,
} from "@et/contracts"
import {
  certificate,
  certificateTemplate,
  course,
  db,
  employee,
  user,
} from "@et/db"
import { HttpStatus, Inject, Injectable, Logger } from "@nestjs/common"
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import { type AuditRecorder, InjectAudit } from "../common/audit.port.js"
import {
  dateFilter,
  escapeLike,
  type ListFilterRule,
  matchingEnumValues,
  paginate,
  textFilter,
  textMatch,
} from "../common/list-query.js"
import { apiError } from "../http/api-error.js"
import { STORAGE, type StoragePort } from "../media/storage.js"
import { renderCertificatePdf } from "./certificate-pdf.js"

const DEFAULT_TEMPLATE_ID = "default"
const LOGO_KEY_PREFIX = "certificate-template/logo/"

const certificateSortColumns = {
  certificateNumber: certificate.certificateNumber,
  issuedAt: certificate.issuedAt,
} as const

/** Matches through a joined column by re-checking the FK link in an EXISTS. */
function certificateFilter(rule: ListFilterRule): SQL {
  switch (rule.field) {
    case "status":
      return inArray(
        certificate.status,
        matchingEnumValues(CERTIFICATE_STATUS_LABELS, rule) as never[]
      )
    case "issuedAt":
      return dateFilter(certificate.issuedAt, rule)
    case "employeeName": {
      const { predicate, negate } = textMatch(user.name, rule)
      const match = exists(
        db
          .select({ id: sql`1` })
          .from(employee)
          .innerJoin(user, eq(user.id, employee.id))
          .where(and(eq(employee.id, certificate.employeeId), predicate))
      )
      return negate ? sql`not ${match}` : match
    }
    case "courseTitle": {
      const { predicate, negate } = textMatch(course.title, rule)
      const match = exists(
        db
          .select({ id: sql`1` })
          .from(course)
          .where(and(eq(course.id, certificate.courseId), predicate))
      )
      return negate ? sql`not ${match}` : match
    }
    default:
      return textFilter(certificate.certificateNumber, rule)
  }
}

function serializeCertificate<
  T extends {
    employee: { employeeNumber: string; user: { name: string } | null } | null
    course: { code: string; title: string } | null
  },
>(row: T) {
  const { employee: emp, course: crs, pdfObjectKey: _pdfObjectKey, ...rest } =
    row as T & { pdfObjectKey?: string | null }
  return {
    ...rest,
    employeeNumber: emp?.employeeNumber ?? "",
    employeeName: emp?.user?.name ?? "",
    courseCode: crs?.code ?? "",
    courseTitle: crs?.title ?? "",
  }
}

function serializeTemplate(row: typeof certificateTemplate.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    issuerName: row.issuerName,
    logoObjectKey: row.logoObjectKey,
    updatedAt: row.updatedAt,
  }
}

@Injectable()
export class CertificatesService {
  private readonly logger = new Logger(CertificatesService.name)

  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(STORAGE) private readonly storage: StoragePort,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  /** Certificates visible to the actor: all for admins, own only for learners. */
  async page(query: CertificateListQuery, conditions: SQL) {
    const filters: SQL[] = [conditions]
    if (query.search) {
      const like = `%${escapeLike(query.search)}%`
      filters.push(
        or(
          ilike(certificate.certificateNumber, like),
          exists(
            db
              .select({ id: sql`1` })
              .from(employee)
              .innerJoin(user, eq(user.id, employee.id))
              .where(
                and(
                  eq(employee.id, certificate.employeeId),
                  ilike(user.name, like)
                )
              )
          ),
          exists(
            db
              .select({ id: sql`1` })
              .from(course)
              .where(
                and(
                  eq(course.id, certificate.courseId),
                  or(ilike(course.code, like), ilike(course.title, like))
                )
              )
          )
        )!
      )
    }

    filters.push(...query.filter.map(certificateFilter))

    const where = and(...filters)
    const order = query.sort.direction === "asc" ? asc : desc

    return await paginate(
      query,
      async (window) =>
        (
          await db.query.certificate.findMany({
            where,
            with: {
              employee: {
                columns: { employeeNumber: true },
                with: { user: { columns: { name: true } } },
              },
              course: { columns: { code: true, title: true } },
            },
            orderBy: [
              order(certificateSortColumns[query.sort.field]),
              order(certificate.id),
            ],
            ...window,
          })
        ).map(serializeCertificate),
      () => db.select({ value: count() }).from(certificate).where(where)
    )
  }

  /**
   * Public verification by opaque code (CRT-006). Returns only non-sensitive
   * fields; an unknown code is a deliberate 404 so the caller can show a clear
   * "not found / invalid" result. `valid` reflects a currently issued status.
   */
  async verify(code: string) {
    const row = await db.query.certificate.findFirst({
      where: eq(certificate.verificationCode, code),
      with: {
        employee: { with: { user: { columns: { name: true } } } },
        course: { columns: { title: true } },
      },
    })

    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Certificate not found")
    }

    return {
      valid: row.status === "issued",
      certificateNumber: row.certificateNumber,
      learnerName: row.employee?.user?.name ?? "",
      courseTitle: row.course?.title ?? "",
      issuedAt: row.issuedAt,
      status: row.status,
    }
  }

  async getTemplate() {
    return serializeTemplate(await this.requireTemplate())
  }

  async updateTemplate(actorId: string, input: CertificateTemplateInput) {
    const existing = await this.requireTemplate()
    await this.authz.assert(
      actorId,
      "update",
      an("CertificateTemplate", existing),
      ["title", "issuerName", "logoObjectKey"]
    )

    let logoObjectKey = existing.logoObjectKey
    if (input.logoObjectKey !== undefined) {
      if (input.logoObjectKey == null) {
        logoObjectKey = null
      } else {
        logoObjectKey = await this.acceptLogoObjectKey(
          actorId,
          input.logoObjectKey
        )
      }
    }

    const [updated] = await db
      .update(certificateTemplate)
      .set({
        title: input.title,
        issuerName: input.issuerName,
        logoObjectKey,
      })
      .where(eq(certificateTemplate.id, DEFAULT_TEMPLATE_ID))
      .returning()

    if (!updated) {
      apiError(HttpStatus.NOT_FOUND, "Certificate template not found")
    }

    await this.audit?.record({
      actorId,
      actorType: "USER",
      action: "CERTIFICATE_TEMPLATE_UPDATED",
      resourceType: "certificate_template",
      resourceId: updated.id,
      newValues: {
        title: updated.title,
        issuerName: updated.issuerName,
        logoObjectKey: updated.logoObjectKey,
      },
    })

    return serializeTemplate(updated)
  }

  async createLogoUploadUrl(
    actorId: string,
    input: CertificateLogoUploadUrlInput
  ) {
    const existing = await this.requireTemplate()
    await this.authz.assert(
      actorId,
      "update",
      an("CertificateTemplate", existing),
      ["logoObjectKey"]
    )

    const contentType = input.contentType.trim().toLowerCase()
    if (
      !(CERTIFICATE_LOGO_ALLOWED_MIME as readonly string[]).includes(
        contentType
      )
    ) {
      apiError(HttpStatus.BAD_REQUEST, "Logo must be a PNG or JPEG image.")
    }
    if (input.sizeBytes > CERTIFICATE_LOGO_MAX_BYTES) {
      apiError(
        HttpStatus.BAD_REQUEST,
        `Logo must be at most ${CERTIFICATE_LOGO_MAX_BYTES} bytes.`
      )
    }

    const objectKey = `${LOGO_KEY_PREFIX}${actorId}/${crypto.randomUUID()}`
    const uploadUrl = await this.storage.presignPut(objectKey, {
      contentType,
      sizeBytes: input.sizeBytes,
    })
    return { uploadUrl, objectKey }
  }

  /**
   * Signed download URL for an issued certificate PDF. Generates the PDF on
   * first request when issuance finished before the storage write completed.
   */
  async pdfDownloadUrl(
    actorId: string,
    certificateId: string,
    conditions: SQL
  ) {
    const row = await db.query.certificate.findFirst({
      where: and(eq(certificate.id, certificateId), conditions),
    })
    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Certificate not found")
    }
    await this.authz.assert(actorId, "read", an("Certificate", row))

    const objectKey =
      row.pdfObjectKey ?? (await this.renderAndStorePdf(row.id))
    if (!objectKey) {
      apiError(HttpStatus.NOT_FOUND, "Certificate PDF is not available")
    }

    const url = await this.storage.presignGet(objectKey, {
      disposition: "attachment",
      filename: `${row.certificateNumber}.pdf`,
      contentType: "application/pdf",
    })
    return { url }
  }

  /**
   * After-commit hook: render the PDF into object storage and persist
   * `pdfObjectKey` on the certificate row. Failures are logged only — the
   * enrollment already committed; `GET …/pdf` regenerates when the key is null.
   */
  async renderIssuedCertificatePdf(certificateId: string | null | undefined) {
    if (!certificateId) return
    try {
      await this.renderAndStorePdf(certificateId)
    } catch (error) {
      this.logger.error(
        `Certificate PDF render failed for ${certificateId}`,
        error instanceof Error ? error.stack : error
      )
    }
  }

  async renderAndStorePdf(certificateId: string): Promise<string> {
    const row = await db.query.certificate.findFirst({
      where: eq(certificate.id, certificateId),
      with: {
        employee: { with: { user: { columns: { name: true } } } },
        course: { columns: { title: true } },
        enrollment: { columns: { completedAt: true } },
      },
    })
    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Certificate not found")
    }
    if (row.pdfObjectKey) {
      return row.pdfObjectKey
    }

    const template = await this.requireTemplate()
    let logoBytes: Uint8Array | null = null
    let logoContentType: string | null = null
    if (template.logoObjectKey) {
      const logo = await this.storage.getObject(template.logoObjectKey)
      if (logo) {
        logoBytes = logo.body
        logoContentType = logo.contentType
      }
    }

    const pdf = await renderCertificatePdf({
      title: template.title,
      issuerName: template.issuerName,
      learnerName: row.employee?.user?.name ?? "",
      courseTitle: row.course?.title ?? "",
      certificateNumber: row.certificateNumber,
      verificationCode: row.verificationCode,
      issuedAt: row.issuedAt,
      completedAt: row.enrollment?.completedAt ?? row.issuedAt,
      logoBytes,
      logoContentType,
    })

    const objectKey = `certificates/pdf/${row.id}.pdf`
    await this.storage.putObject(objectKey, pdf, "application/pdf")
    await db
      .update(certificate)
      .set({ pdfObjectKey: objectKey })
      .where(eq(certificate.id, row.id))
    return objectKey
  }

  private async requireTemplate() {
    const existing = await db.query.certificateTemplate.findFirst({
      where: eq(certificateTemplate.id, DEFAULT_TEMPLATE_ID),
    })
    if (existing) return existing

    const [created] = await db
      .insert(certificateTemplate)
      .values({
        id: DEFAULT_TEMPLATE_ID,
        title: "Certificate of Completion",
        issuerName: "Learning Management System",
        logoObjectKey: null,
      })
      .onConflictDoNothing({ target: certificateTemplate.id })
      .returning()

    if (created) return created

    const again = await db.query.certificateTemplate.findFirst({
      where: eq(certificateTemplate.id, DEFAULT_TEMPLATE_ID),
    })
    if (!again) {
      apiError(HttpStatus.NOT_FOUND, "Certificate template not found")
    }
    return again
  }

  private async acceptLogoObjectKey(actorId: string, objectKey: string) {
    const expected = new RegExp(
      `^${LOGO_KEY_PREFIX}${actorId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/[0-9a-f-]{36}$`,
      "i"
    )
    if (!expected.test(objectKey)) {
      apiError(HttpStatus.BAD_REQUEST, "Logo upload key is invalid.")
    }
    const head = await this.storage.headObject(objectKey)
    if (!head) {
      apiError(HttpStatus.BAD_REQUEST, "Logo upload was not found.")
    }
    const contentType = (head.contentType ?? "").toLowerCase()
    if (
      !(CERTIFICATE_LOGO_ALLOWED_MIME as readonly string[]).includes(
        contentType
      )
    ) {
      apiError(HttpStatus.BAD_REQUEST, "Logo must be a PNG or JPEG image.")
    }
    if (
      head.sizeBytes != null &&
      head.sizeBytes > CERTIFICATE_LOGO_MAX_BYTES
    ) {
      apiError(
        HttpStatus.BAD_REQUEST,
        `Logo must be at most ${CERTIFICATE_LOGO_MAX_BYTES} bytes.`
      )
    }
    return objectKey
  }
}
