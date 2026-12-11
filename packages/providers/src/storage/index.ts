import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join, normalize, relative, sep } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export interface StorageProvider {
  /** Store bytes at a root-relative path; returns the stored path. */
  put(relativePath: string, data: Buffer): Promise<string>;
  getBuffer(relativePath: string): Promise<Buffer>;
  getStream(relativePath: string): Promise<Readable>;
  /** Delete a root-relative path or directory prefix recursively. */
  deletePrefix(relativePath: string): Promise<void>;
  exists(relativePath: string): Promise<boolean>;
}

/** `<userId>/<documentId>/<versionId>/<safeFilename>` layout used by ingestion. */
export function documentStoragePath(userId: string, documentId: string, versionId: string, fileName: string): string {
  for (const seg of [userId, documentId, versionId]) {
    if (!seg || seg.includes("/") || seg.includes("\\") || seg === "." || seg === "..") {
      throw new Error(`Invalid storage path segment: ${seg}`);
    }
  }
  const safe = basename(fileName).replace(/[^\w.\-]+/g, "_").slice(0, 180) || "file";
  return [userId, documentId, versionId, safe].join("/");
}

/** Normalizes and validates a relative object key, preventing path traversal. */
function normalizeObjectKey(relativePath: string, prefix?: string): string {
  const parts = relativePath
    .replace(/\\/g, "/")
    .split("/")
    .filter((p) => p !== "" && p !== ".");
  if (parts.length === 0 || parts.some((p) => p === "..")) {
    throw new Error(`Invalid storage key: ${relativePath}`);
  }
  const cleanPrefix = (prefix ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
  return cleanPrefix ? `${cleanPrefix}/${parts.join("/")}` : parts.join("/");
}

export class LocalStorageProvider implements StorageProvider {
  constructor(private readonly rootDir: string) {}

  /** Resolve a root-relative path, refusing anything that escapes the root. */
  private resolve(relativePath: string): string {
    const normalized = normalize(relativePath);
    const abs = join(this.rootDir, normalized);
    const rel = relative(this.rootDir, abs);
    if (rel === ".." || rel.startsWith(`..${sep}`) || rel === "" || rel === ".") {
      throw new Error(`Path escapes storage root: ${relativePath}`);
    }
    return abs;
  }

  async put(relativePath: string, data: Buffer): Promise<string> {
    const abs = this.resolve(relativePath);
    await mkdir(join(abs, ".."), { recursive: true });
    await writeFile(abs, data);
    return normalize(relativePath);
  }

  async getBuffer(relativePath: string): Promise<Buffer> {
    return readFile(this.resolve(relativePath));
  }

  async getStream(relativePath: string): Promise<Readable> {
    const abs = this.resolve(relativePath);
    await stat(abs);
    return createReadStream(abs);
  }

  async deletePrefix(relativePath: string): Promise<void> {
    await rm(this.resolve(relativePath), { recursive: true, force: true });
  }

  async exists(relativePath: string): Promise<boolean> {
    try {
      await stat(this.resolve(relativePath));
      return true;
    } catch {
      return false;
    }
  }
}

export interface S3StorageConfig {
  bucket: string;
  region?: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
  prefix?: string;
  client?: S3Client;
}

/**
 * S3-compatible object storage provider (Cloudflare R2, AWS S3, MinIO, Backblaze B2).
 */
export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly prefix?: string;

  constructor(config: S3StorageConfig) {
    this.bucket = config.bucket;
    this.prefix = config.prefix;
    this.client =
      config.client ??
      new S3Client({
        region: config.region ?? "auto",
        endpoint: config.endpoint,
        forcePathStyle: config.forcePathStyle,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });
  }

  private key(relativePath: string): string {
    return normalizeObjectKey(relativePath, this.prefix);
  }

  async put(relativePath: string, data: Buffer): Promise<string> {
    const key = this.key(relativePath);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: data,
      }),
    );
    return normalizeObjectKey(relativePath);
  }

  async getBuffer(relativePath: string): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: this.key(relativePath),
      }),
    );
    if (!res.Body) throw new Error(`Empty object body for ${relativePath}`);
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async getStream(relativePath: string): Promise<Readable> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: this.key(relativePath),
      }),
    );
    if (!res.Body) throw new Error(`Empty object body for ${relativePath}`);
    if (res.Body instanceof Readable) return res.Body;
    const body = res.Body as { transformToWebStream?: () => unknown };
    if (typeof body.transformToWebStream === "function") {
      return Readable.fromWeb(body.transformToWebStream() as NodeWebReadableStream);
    }
    return Readable.from(Buffer.from(await res.Body.transformToByteArray()));
  }

  async deletePrefix(relativePath: string): Promise<void> {
    const baseKey = this.key(relativePath).replace(/\/+$/, "");
    // Match exact key (single file) and `<prefix>/` (directory subtree).
    const prefixes = [baseKey];
    let continuationToken: string | undefined;

    for (const prefix of prefixes) {
      do {
        const listed = await this.client.send(
          new ListObjectsV2Command({
            Bucket: this.bucket,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          }),
        );
        const keys = (listed.Contents ?? [])
          .map((item) => item.Key)
          .filter((k): k is string => Boolean(k && (k === baseKey || k.startsWith(`${baseKey}/`))));

        for (let i = 0; i < keys.length; i += 1000) {
          const batch = keys.slice(i, i + 1000).map((Key) => ({ Key }));
          if (batch.length > 0) {
            await this.client.send(
              new DeleteObjectsCommand({
                Bucket: this.bucket,
                Delete: { Objects: batch, Quiet: true },
              }),
            );
          }
        }
        continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
      } while (continuationToken);
    }
  }

  async exists(relativePath: string): Promise<boolean> {
    const key = this.key(relativePath).replace(/\/+$/, "");
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch {
      const listed = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: `${key}/`,
          MaxKeys: 1,
        }),
      );
      return (listed.Contents?.length ?? 0) > 0;
    }
  }
}

export type StorageProviderMode = "auto" | "s3" | "local";

export interface StorageFactoryOptions {
  mode?: StorageProviderMode;
  uploadDir?: string;
  s3?: {
    bucket?: string;
    region?: string;
    endpoint?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    forcePathStyle?: boolean;
    prefix?: string;
    client?: S3Client;
  };
}

/**
 * Selects Cloudflare R2 / S3-compatible object storage as the primary backend
 * when configured, falling back to `LocalStorageProvider` when S3 vars are unset.
 */
export function createStorageProvider(options: StorageFactoryOptions = {}): StorageProvider {
  const mode = options.mode ?? "auto";
  const s3 = options.s3;
  const hasAnyS3 = Boolean(s3?.bucket || s3?.accessKeyId || s3?.secretAccessKey || s3?.endpoint);
  const useS3 = mode === "s3" || (mode === "auto" && hasAnyS3);

  if (useS3) {
    if (!s3?.bucket || !s3?.accessKeyId || !s3?.secretAccessKey) {
      throw new Error(
        "Incomplete S3/R2 storage configuration: S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are all required.",
      );
    }
    return new S3StorageProvider({
      bucket: s3.bucket,
      region: s3.region,
      endpoint: s3.endpoint,
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
      forcePathStyle: s3.forcePathStyle,
      prefix: s3.prefix,
      client: s3.client,
    });
  }

  return new LocalStorageProvider(options.uploadDir ?? "./uploads");
}
