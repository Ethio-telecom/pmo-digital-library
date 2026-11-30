import { Conditions, UsePermision } from "@et/authz"
import {
  type CertificateListQuery,
  type CertificateLogoUploadUrlInput,
  type CertificateTemplateInput,
  certificateListQuerySchema,
  certificateLogoUploadUrlInputSchema,
  certificateTemplateInputSchema,
} from "@et/contracts"
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common"
import {
  AllowAnonymous,
  Session,
  type UserSession,
} from "@thallesp/nestjs-better-auth"
import type { SQL } from "drizzle-orm"
import { CertificatesService } from "./certificates.service.js"

@Controller("certificates")
export class CertificatesController {
  constructor(
    @Inject(CertificatesService)
    private readonly certificates: CertificatesService
  ) {}

  @Get()
  @UsePermision("read", "Certificate")
  page(
    @Query({ schema: certificateListQuerySchema }) query: CertificateListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.certificates.page(query, conditions)
  }

  /**
   * Public verification (CRT-006). Anonymous by product intent; returns only
   * non-sensitive fields and a 404 for an unknown code. The global throttler
   * still applies, and the code is an opaque high-entropy key.
   */
  @Get("verify/:code")
  @AllowAnonymous()
  verify(@Param("code") code: string) {
    return this.certificates.verify(code)
  }

  @Get(":id/pdf")
  @UsePermision("read", "Certificate")
  pdf(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.certificates.pdfDownloadUrl(session.user.id, id, conditions)
  }
}

@Controller("certificate-template")
export class CertificateTemplateController {
  constructor(
    @Inject(CertificatesService)
    private readonly certificates: CertificatesService
  ) {}

  @Get()
  @UsePermision("read", "CertificateTemplate")
  get() {
    return this.certificates.getTemplate()
  }

  @Put()
  @UsePermision("update", "CertificateTemplate")
  update(
    @Session() session: UserSession,
    @Body({ schema: certificateTemplateInputSchema })
    body: CertificateTemplateInput
  ) {
    return this.certificates.updateTemplate(session.user.id, body)
  }

  @Post("logo/upload-url")
  @UsePermision("update", "CertificateTemplate")
  logoUploadUrl(
    @Session() session: UserSession,
    @Body({ schema: certificateLogoUploadUrlInputSchema })
    body: CertificateLogoUploadUrlInput
  ) {
    return this.certificates.createLogoUploadUrl(session.user.id, body)
  }
}
