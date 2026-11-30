import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Put,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import type { Request, Response } from "express"
import { MemoryStorage, STORAGE, type StoragePort } from "./storage.js"

/**
 * Browser-facing PUT/GET for `STORAGE_DRIVER=memory`. Signed query params
 * stand in for S3 presign signatures so local uploads work without MinIO.
 */
@AllowAnonymous()
@Controller("dev-objects")
export class DevObjectsController {
  constructor(@Inject(STORAGE) private readonly storage: StoragePort) {}

  @Put()
  async put(
    @Query("key") key: string | undefined,
    @Query("op") op: string | undefined,
    @Query("exp") exp: string | undefined,
    @Query("sig") sig: string | undefined,
    @Req() req: Request,
    @Res() res: Response
  ) {
    const memory = this.requireMemory()
    if (!key) throw new NotFoundException("Object not found")
    this.assertSignature(memory, { key, op, exp, sig, expectedOp: "put" })

    const chunks: Buffer[] = []
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
    const body = Buffer.concat(chunks)
    const contentType =
      typeof req.headers["content-type"] === "string"
        ? req.headers["content-type"]
        : null
    try {
      memory.writeObject(key, body, contentType)
    } catch (error) {
      res
        .status(400)
        .type("text/plain")
        .send(error instanceof Error ? error.message : "Upload rejected")
      return
    }
    res.status(200).end()
  }

  @Get()
  async get(
    @Query("key") key: string | undefined,
    @Query("op") op: string | undefined,
    @Query("exp") exp: string | undefined,
    @Query("sig") sig: string | undefined,
    @Query("disposition") disposition: string | undefined,
    @Query("filename") filename: string | undefined,
    @Query("contentType") contentTypeQuery: string | undefined,
    @Req() req: Request,
    @Res() res: Response
  ) {
    const memory = this.requireMemory()
    if (!key) throw new NotFoundException("Object not found")
    this.assertSignature(memory, { key, op, exp, sig, expectedOp: "get" })

    const object = memory.readObject(key)
    if (!object?.body) throw new NotFoundException("Object not found")

    const contentType =
      contentTypeQuery || object.contentType || "application/octet-stream"
    const body = object.body
    const size = body.byteLength

    if (disposition === "attachment") {
      const safeName = filename?.replaceAll(/["\r\n]/g, "") || "download"
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeName}"`
      )
    } else {
      res.setHeader("Content-Disposition", "inline")
    }
    res.setHeader("Accept-Ranges", "bytes")
    res.setHeader("Content-Type", contentType)

    const range = req.headers.range
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range)
      if (!match) {
        res.status(416).setHeader("Content-Range", `bytes */${size}`).end()
        return
      }
      const start = match[1] ? Number(match[1]) : 0
      const end = match[2] ? Number(match[2]) : size - 1
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < 0 ||
        end < start ||
        start >= size
      ) {
        res.status(416).setHeader("Content-Range", `bytes */${size}`).end()
        return
      }
      const clampedEnd = Math.min(end, size - 1)
      const slice = body.subarray(start, clampedEnd + 1)
      res.status(206)
      res.setHeader("Content-Range", `bytes ${start}-${clampedEnd}/${size}`)
      res.setHeader("Content-Length", String(slice.byteLength))
      res.end(slice)
      return
    }

    res.setHeader("Content-Length", String(size))
    res.status(200).end(body)
  }

  private requireMemory(): MemoryStorage {
    if (!(this.storage instanceof MemoryStorage)) {
      throw new NotFoundException("Object not found")
    }
    return this.storage
  }

  private assertSignature(
    memory: MemoryStorage,
    input: {
      key: string
      op: string | undefined
      exp: string | undefined
      sig: string | undefined
      expectedOp: "put" | "get"
    }
  ) {
    if (
      input.op !== input.expectedOp ||
      !input.exp ||
      !input.sig ||
      !memory.verifySignature({
        key: input.key,
        op: input.expectedOp,
        exp: input.exp,
        sig: input.sig,
      })
    ) {
      throw new UnauthorizedException("Invalid or expired storage URL")
    }
  }
}
