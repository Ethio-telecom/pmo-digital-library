import { AuthzModule as AuthorizationModule } from "@et/authz"
import { db } from "@et/db"
import { Module } from "@nestjs/common"

import { AbilitiesController } from "./abilities.controller.js"
import { loadRulesForUser } from "./permissions.js"
import { SUBJECT_TABLES } from "./subject-tables.js"

@Module({
  imports: [
    AuthorizationModule.forRoot({
      loadRules: (userId) => loadRulesForUser(userId, db),
      subjects: SUBJECT_TABLES,
    }),
  ],
  controllers: [AbilitiesController],
  exports: [AuthorizationModule],
})
export class AuthzModule {}
