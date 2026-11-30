import { drizzleAdapter } from "@better-auth/drizzle-adapter"
import { account, db, session, user, verification } from "@et/db"
import { betterAuth } from "better-auth"
import { bearer } from "better-auth/plugins"

import { env } from "./env.js"

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  basePath: "/api/v1/auth",
  trustedOrigins: [env.WEB_ORIGIN],
  rateLimit: {
    // Integration suites sign up many users in one process; keep prod/dev limited.
    enabled: process.env.PERMISSION_INTEGRATION_TEST !== "1",
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user,
      session,
      account,
      verification,
    },
  }),
  emailAndPassword: {
    enabled: true,
  },
  plugins: [bearer()],
})
