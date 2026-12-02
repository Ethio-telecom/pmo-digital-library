import { Global, Module, type Provider } from "@nestjs/common"
import { createMail, MAIL } from "./mail.js"

const mailProvider: Provider = {
  provide: MAIL,
  useFactory: createMail,
}

/** Provides the mail port globally so feature modules can inject it. */
@Global()
@Module({
  providers: [mailProvider],
  exports: [MAIL],
})
export class MailModule {}
