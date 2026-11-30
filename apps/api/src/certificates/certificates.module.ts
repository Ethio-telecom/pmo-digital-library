import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import {
  CertificatesController,
  CertificateTemplateController,
} from "./certificates.controller.js"
import { CertificatesService } from "./certificates.service.js"

@Module({
  imports: [AuthzModule],
  controllers: [CertificatesController, CertificateTemplateController],
  providers: [CertificatesService],
  exports: [CertificatesService],
})
export class CertificatesModule {}
