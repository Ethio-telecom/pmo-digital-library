import type { INestApplication } from "@nestjs/common"
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger"
import { apiReference } from "@scalar/nestjs-api-reference"
import type { Request, Response } from "express"
import { z } from "zod"

import { API_VERSION } from "./api-version.js"
import { documentResponses } from "./openapi-responses.js"

export function configureOpenApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle("ET Starter Kit API")
    .setDescription(
      "Authenticate with a Better Auth session token in the Bearer header."
    )
    .setVersion(API_VERSION)
    .addBearerAuth(
      { type: "http", scheme: "bearer", bearerFormat: "session token" },
      "bearer"
    )
    .build()

  const document = SwaggerModule.createDocument(app, config, {
    standardSchemaConverter: (schema, { schemaType }) => {
      if (!(schema instanceof z.ZodType)) return undefined
      return {
        schema: z.toJSONSchema(schema, {
          target: "openapi-3.0",
          io: schemaType,
          unrepresentable: ({ zodSchema }) =>
            zodSchema._zod.def.type === "date"
              ? { type: "string", format: "date-time" }
              : "throw",
        }),
      }
    },
  })
  documentResponses(document)
  for (const [path, operations] of Object.entries(document.paths)) {
    if (path === "/health" || path === "/metrics") continue
    for (const operation of Object.values(operations ?? {})) {
      if (
        operation &&
        typeof operation === "object" &&
        "responses" in operation
      ) {
        operation.security = [{ bearer: [] }]
      }
    }
  }

  app
    .getHttpAdapter()
    .get("/openapi.json", (_request: Request, response: Response) => {
      response.json(document)
    })

  // The interactive reference stays off in production; /openapi.json remains.
  if (process.env.NODE_ENV !== "production") {
    app.use("/docs", apiReference({ url: "/openapi.json" }))
  }
}
