import { Module } from "@nestjs/common"
import { AuthzModule } from "../authz/authz.module.js"
import { CertificatesController } from "./certificates.controller.js"
import { CertificatesService } from "./certificates.service.js"

@Module({
  imports: [AuthzModule],
  controllers: [CertificatesController],
  providers: [CertificatesService],
})
export class CertificatesModule {}
