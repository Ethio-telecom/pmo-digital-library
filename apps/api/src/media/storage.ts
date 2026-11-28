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
 * Object-storage boundary. Bytes never pass through the API: callers get a
 * presigned PUT/GET URL, and the API only records/verifies metadata. Concrete
 * adapters: S3-compatible (dev/prod) and in-memory (tests, hermetic).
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
  headObject(key: string): Promise<StorageObjectInfo | null>
  deleteObject(key: string): Promise<void>
}

const UPLOAD_TTL_SECONDS = 900
const STREAM_TTL_SECONDS = 6 * 60 * 60

/**
 * Test double. Records the object at presign time (simulating a completed
 * upload) so `headObject` verifies immediately without a real PUT. Never used
 * in production — `STORAGE_DRIVER=memory` only under test.
 */
export class MemoryStorage implements StoragePort {
  private readonly objects = new Map<string, StorageObjectInfo>()

  async presignPut(
    key: string,
    input: { contentType: string; sizeBytes: number }
  ): Promise<string> {
    this.objects.set(key, {
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    })
    return `memory://put/${key}`
  }

  async presignGet(key: string, options: GetObjectOptions): Promise<string> {
    const suffix =
      options.disposition === "attachment" ? "attachment" : "inline"
    return `memory://get/${key}?disposition=${suffix}`
  }

  async presignStream(
    key: string,
    options: { contentType: string }
  ): Promise<string> {
    return `memory://stream/${key}?contentType=${encodeURIComponent(options.contentType)}`
  }

  async headObject(key: string): Promise<StorageObjectInfo | null> {
    return this.objects.get(key) ?? null
  }

  async deleteObject(key: string): Promise<void> {
    this.objects.delete(key)
  }

  /** Test helper: seed an object as if it had been uploaded. */
  seed(key: string, info: StorageObjectInfo) {
    this.objects.set(key, info)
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

/** Builds the storage adapter selected by `STORAGE_DRIVER`. */
export function createStorage(): StoragePort {
  if (env.STORAGE_DRIVER === "memory") return new MemoryStorage()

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
