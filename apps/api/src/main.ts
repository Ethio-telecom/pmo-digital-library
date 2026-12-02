import "reflect-metadata"

import { NestFactory } from "@nestjs/core"
import { Logger } from "nestjs-pino"
import { AppModule } from "./app.module.js"
import { env } from "./env.js"
import { configureApp } from "./http/configure-app.js"
import { configureOpenApi } from "./http/openapi.js" // feature:apiDocs

const app = await NestFactory.create(AppModule, {
  bodyParser: false,
  bufferLogs: true,
})
app.useLogger(app.get(Logger))
// Trust Dokploy/Traefik so Secure cookies and client IP use X-Forwarded-*.
app.getHttpAdapter().getInstance().set("trust proxy", 1)
configureApp(app)
configureOpenApi(app) // feature:apiDocs
app.enableShutdownHooks()

await app.listen(env.PORT)
app.get(Logger).log(`API listening on http://localhost:${env.PORT}`)
