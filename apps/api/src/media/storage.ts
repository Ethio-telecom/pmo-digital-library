import { createHmac, timingSafeEqual } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { env } from "../env.js"

/** Injection token for the object-storage port. */
export const STORAGE = Symbol("STORAGE")

export type StorageObjectInfo = {
  contentType: string | null
  sizeBytes: number | null
}

export type GetObjectOptions = {
  /** `attachment` triggers a download; `inline` renders in the browser. */
  disposition: "inline" | "attachment"
  filename?: string
  contentType?: string
  expiresInSeconds?: number
}

/**
 * Object-storage boundary. Browser uploads/downloads use presigned PUT/GET
 * URLs; the API records/verifies metadata. Server-side `putObject` / `getObject`
 * cover generated artifacts (certificate PDFs) and reading template logos.
 * Adapters: S3-compatible (dev/prod) and in-memory (local/tests).
 */
export interface StoragePort {
  presignPut(
    key: string,
    input: { contentType: string; sizeBytes: number }
  ): Promise<string>
  presignGet(key: string, options: GetObjectOptions): Promise<string>
  /**
   * Signs an inline, range-capable GET for in-browser media playback. The
   * browser's `<video>` element issues HTTP Range requests against this URL and
   * the object store answers with 206 Partial Content. TTL is longer than a
   * download so a long video does not expire mid-playback.
   */
  presignStream(key: string, options: { contentType: string }): Promise<string>
  putObject(
    key: string,
    body: Buffer,
    contentType: string
  ): Promise<void>
  getObject(
    key: string
  ): Promise<{ body: Buffer; contentType: string | null } | null>
  headObject(key: string): Promise<StorageObjectInfo | null>
  deleteObject(key: string): Promise<void>
}

const UPLOAD_TTL_SECONDS = 900
const STREAM_TTL_SECONDS = 6 * 60 * 60

type MemoryObject = StorageObjectInfo & { body?: Buffer }

/**
 * Local/dev and hermetic-test object store. Presign URLs point at
 * `/api/v1/dev-objects` on `WEB_ORIGIN` (Vite proxies `/api` to the API) so the
 * browser can PUT/GET like MinIO/S3. When `persistDir` is set, bytes survive
 * API restarts; tests omit it and stay in-process only.
 *
 * `presignPut` still records metadata immediately so integration tests that
 * skip the browser PUT can call `createVideo` right after upload-url.
 */
export class MemoryStorage implements StoragePort {
  private readonly objects = new Map<string, MemoryObject>()

  constructor(
    private readonly publicOrigin: string,
    private readonly signingSecret: string,
    private readonly persistDir?: string
  ) {
    if (this.persistDir) {
      fs.mkdirSync(this.persistDir, { recursive: true })
    }
  }

  async presignPut(
    key: string,
    input: { contentType: string; sizeBytes: number }
  ): Promise<string> {
    this.objects.set(key, {
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    })
    return this.signedUrl(key, "put", UPLOAD_TTL_SECONDS, {
      contentType: input.contentType,
    })
  }

  async presignGet(key: string, options: GetObjectOptions): Promise<string> {
    const disposition =
      options.disposition === "attachment" ? "attachment" : "inline"
    return this.signedUrl(key, "get", options.expiresInSeconds ?? 300, {
      disposition,
      ...(options.contentType ? { contentType: options.contentType } : {}),
      ...(options.filename ? { filename: options.filename } : {}),
    })
  }

  async presignStream(
    key: string,
    options: { contentType: string }
  ): Promise<string> {
    return this.signedUrl(key, "get", STREAM_TTL_SECONDS, {
      disposition: "inline",
      contentType: options.contentType,
    })
  }

  async putObject(
    key: string,
    body: Buffer,
    contentType: string
  ): Promise<void> {
    // Server-written artifacts (e.g. certificate PDFs) are not bounded by a
    // prior presign reservation, so write metadata + body directly.
    const info: MemoryObject = {
      contentType,
      sizeBytes: body.byteLength,
      body,
    }
    this.objects.set(key, info)
    if (!this.persistDir) return
    const filePath = this.objectPath(key)
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, body)
    fs.writeFileSync(
      `${filePath}.json`,
      JSON.stringify({
        contentType: info.contentType,
        sizeBytes: info.sizeBytes,
      })
    )
  }

  async getObject(
    key: string
  ): Promise<{ body: Buffer; contentType: string | null } | null> {
    const row = this.readObject(key)
    if (!row?.body) return null
    return { body: row.body, contentType: row.contentType }
  }

  async headObject(key: string): Promise<StorageObjectInfo | null> {
    const row = this.readObject(key)
    if (!row) return null
    return { contentType: row.contentType, sizeBytes: row.sizeBytes }
  }

  async deleteObject(key: string): Promise<void> {
    this.objects.delete(key)
    if (!this.persistDir) return
    const filePath = this.objectPath(key)
    const metaPath = `${filePath}.json`
    fs.rmSync(filePath, { force: true })
    fs.rmSync(metaPath, { force: true })
  }

  /** Test helper: seed an object as if it had been uploaded. */
  seed(key: string, info: StorageObjectInfo, body?: Buffer) {
    this.objects.set(key, { ...info, body })
    if (body && this.persistDir) {
      this.writeObject(key, body, info.contentType)
    }
  }

  /** Writes bytes from a browser/dev PUT into memory and optional disk. */
  writeObject(key: string, body: Buffer, contentType: string | null) {
    const existing = this.objects.get(key)
    if (
      existing?.sizeBytes != null &&
      body.byteLength > existing.sizeBytes
    ) {
      throw new Error(
        `Upload exceeds declared size (${body.byteLength} > ${existing.sizeBytes}).`
      )
    }
    const info: MemoryObject = {
      contentType: contentType ?? existing?.contentType ?? null,
      sizeBytes: body.byteLength,
      body,
    }
    this.objects.set(key, info)
    if (!this.persistDir) return
    const filePath = this.objectPath(key)
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, body)
    fs.writeFileSync(
      `${filePath}.json`,
      JSON.stringify({
        contentType: info.contentType,
        sizeBytes: info.sizeBytes,
      })
    )
  }

  readObject(key: string): MemoryObject | null {
    const cached = this.objects.get(key)
    if (cached?.body) return cached
    if (!this.persistDir) return cached ?? null

    const filePath = this.objectPath(key)
    if (!fs.existsSync(filePath)) return cached ?? null

    const body = fs.readFileSync(filePath)
    let contentType = cached?.contentType ?? null
    let sizeBytes = body.byteLength
    const metaPath = `${filePath}.json`
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
          contentType?: string | null
          sizeBytes?: number
        }
        contentType = meta.contentType ?? contentType
        sizeBytes = meta.sizeBytes ?? sizeBytes
      } catch {
        // Meta is best-effort; the body file is enough to serve.
      }
    }
    const loaded: MemoryObject = { contentType, sizeBytes, body }
    this.objects.set(key, loaded)
    return loaded
  }

  /** Validates a signed query and returns false when expired or forged. */
  verifySignature(input: {
    key: string
    op: "put" | "get"
    exp: string
    sig: string
  }): boolean {
    const exp = Number(input.exp)
    if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return false
    const expected = this.signature(input.key, input.op, exp)
    try {
      const a = Buffer.from(expected, "hex")
      const b = Buffer.from(input.sig, "hex")
      return a.length === b.length && timingSafeEqual(a, b)
    } catch {
      return false
    }
  }

  private objectPath(key: string): string {
    if (!this.persistDir) {
      throw new Error("persistDir is required for disk paths")
    }
    // Keep object keys under the persist root; reject traversal.
    const resolved = path.resolve(this.persistDir, key)
    if (
      resolved !== this.persistDir &&
      !resolved.startsWith(this.persistDir + path.sep)
    ) {
      throw new Error("Invalid object key")
    }
    return resolved
  }

  private signedUrl(
    key: string,
    op: "put" | "get",
    ttlSeconds: number,
    query: Record<string, string>
  ): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds
    const sig = this.signature(key, op, exp)
    const params = new URLSearchParams({
      ...query,
      op,
      exp: String(exp),
      sig,
    })
    params.set("key", key)
    return `${this.publicOrigin}/api/v1/dev-objects?${params}`
  }

  private signature(key: string, op: "put" | "get", exp: number): string {
    return createHmac("sha256", this.signingSecret)
      .update(`${op}:${key}:${exp}`)
      .digest("hex")
  }
}

/** S3-compatible adapter (MinIO in dev, AWS S3 in production). */
export class S3Storage implements StoragePort {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string
  ) {}

  async presignPut(
    key: string,
    input: { contentType: string; sizeBytes: number }
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: input.contentType,
      // Signed ContentLength so oversized PUTs are rejected by S3/MinIO.
      ContentLength: input.sizeBytes,
    })
    return getSignedUrl(this.client, command, {
      expiresIn: UPLOAD_TTL_SECONDS,
    })
  }

  async presignGet(key: string, options: GetObjectOptions): Promise<string> {
    const disposition =
      options.disposition === "attachment"
        ? `attachment${options.filename ? `; filename="${options.filename}"` : ""}`
        : "inline"
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: disposition,
      ...(options.contentType
        ? { ResponseContentType: options.contentType }
        : {}),
    })
    return getSignedUrl(this.client, command, {
      expiresIn: options.expiresInSeconds ?? 300,
    })
  }

  async presignStream(
    key: string,
    options: { contentType: string }
  ): Promise<string> {
    // No ResponseContentDisposition: the object store serves the bytes inline
    // and answers Range requests with 206, which the browser video element needs.
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentType: options.contentType,
    })
    return getSignedUrl(this.client, command, {
      expiresIn: STREAM_TTL_SECONDS,
    })
  }

  async putObject(
    key: string,
    body: Buffer,
    contentType: string
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ContentLength: body.byteLength,
      })
    )
  }

  async getObject(
    key: string
  ): Promise<{ body: Buffer; contentType: string | null } | null> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key })
      )
      const bytes = await result.Body?.transformToByteArray()
      if (!bytes) return null
      return {
        body: Buffer.from(bytes),
        contentType: result.ContentType ?? null,
      }
    } catch (error) {
      const name = (error as { name?: string }).name
      if (name === "NotFound" || name === "NoSuchKey") return null
      throw error
    }
  }

  async headObject(key: string): Promise<StorageObjectInfo | null> {
    try {
      const result = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key })
      )
      return {
        contentType: result.ContentType ?? null,
        sizeBytes: result.ContentLength ?? null,
      }
    } catch (error) {
      const name = (error as { name?: string }).name
      if (name === "NotFound" || name === "NoSuchKey") return null
      throw error
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key })
    )
  }
}

/** Local media directory for `STORAGE_DRIVER=memory` outside of hermetic tests. */
function localMediaDir() {
  // API `dev`/`start` cwd is `apps/api`; keep blobs at the repo root.
  const cwd = process.cwd()
  return path.resolve(
    cwd,
    cwd.replace(/\\/g, "/").endsWith("apps/api")
      ? "../../.data/media"
      : ".data/media"
  )
}

/** Builds the storage adapter selected by `STORAGE_DRIVER`. */
export function createStorage(): StoragePort {
  if (env.STORAGE_DRIVER === "memory") {
    return new MemoryStorage(
      env.WEB_ORIGIN,
      env.BETTER_AUTH_SECRET,
      // Tests set STORAGE_DRIVER=memory via the test runner and stay ephemeral
      // when NODE_ENV=test; local `pnpm dev` persists so restarts keep uploads.
      process.env.NODE_ENV === "test" ? undefined : localMediaDir()
    )
  }

  const client = new S3Client({
    region: env.S3_REGION,
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    ...(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
      ? {
          credentials: {
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          },
        }
      : {}),
  })
  return new S3Storage(client, env.S3_BUCKET)
}
