import { Conditions, UsePermision } from "@et/authz"
import {
  type CertificateListQuery,
  certificateListQuerySchema,
} from "@et/contracts"
import { Controller, Get, Inject, Param, Query } from "@nestjs/common"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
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
}
