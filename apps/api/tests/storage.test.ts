import { Readable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import {
  LocalStorageProvider,
  S3StorageProvider,
  createStorageProvider,
  type S3StorageConfig,
} from "@repo/providers/storage";
import { getEnv, resetEnvCache } from "../src/config/env.js";

function fakeS3Client() {
  const objects = new Map<string, Buffer>();
  const client = {
    async send(cmd: { constructor: { name: string }; input: Record<string, unknown> }) {
      switch (cmd.constructor.name) {
        case "PutObjectCommand": {
          const key = cmd.input.Key as string;
          const body = cmd.input.Body as Buffer | Uint8Array;
          objects.set(key, Buffer.isBuffer(body) ? body : Buffer.from(body));
          return {};
        }
        case "GetObjectCommand": {
          const buf = objects.get(cmd.input.Key as string);
          if (!buf) throw Object.assign(new Error("NoSuchKey"), { name: "NoSuchKey" });
          return {
            Body: {
              transformToByteArray: async () => new Uint8Array(buf),
            },
          };
        }
        case "HeadObjectCommand": {
          if (!objects.has(cmd.input.Key as string)) {
            throw Object.assign(new Error("NotFound"), { name: "NotFound" });
          }
          return {};
        }
        case "ListObjectsV2Command": {
          const prefix = (cmd.input.Prefix as string | undefined) ?? "";
          const maxKeys = (cmd.input.MaxKeys as number | undefined) ?? 1000;
          const matching = [...objects.keys()]
            .filter((k) => k.startsWith(prefix))
            .slice(0, maxKeys)
            .map((Key) => ({ Key }));
          return { Contents: matching, IsTruncated: false };
        }
        case "DeleteObjectsCommand": {
          const del = cmd.input.Delete as { Objects?: Array<{ Key?: string }> } | undefined;
          for (const item of del?.Objects ?? []) {
            if (item.Key) objects.delete(item.Key);
          }
          return {};
        }
        default:
          throw new Error(`Unsupported S3 command: ${cmd.constructor.name}`);
      }
    },
  } as unknown as NonNullable<S3StorageConfig["client"]>;

  return { client, objects };
}

describe("storage provider (R2/S3 primary + local fallback)", () => {
  const prevEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...prevEnv };
    resetEnvCache();
  });

  it("falls back to LocalStorageProvider when S3/R2 credentials are omitted", () => {
    const provider = createStorageProvider({ uploadDir: "./tmp-uploads" });
    expect(provider).toBeInstanceOf(LocalStorageProvider);
  });

  it("selects S3StorageProvider when R2/S3 config is present", () => {
    const { client } = fakeS3Client();
    const provider = createStorageProvider({
      mode: "auto",
      uploadDir: "./tmp-uploads",
      s3: {
        bucket: "doclens-r2",
        endpoint: "https://acct.r2.cloudflarestorage.com",
        region: "auto",
        accessKeyId: "ak_test",
        secretAccessKey: "sk_test",
        client,
      },
    });
    expect(provider).toBeInstanceOf(S3StorageProvider);
  });

  it("forces local fallback even if S3 vars exist when mode is 'local'", () => {
    const provider = createStorageProvider({
      mode: "local",
      uploadDir: "./tmp-uploads",
      s3: {
        bucket: "doclens-r2",
        accessKeyId: "ak_test",
        secretAccessKey: "sk_test",
      },
    });
    expect(provider).toBeInstanceOf(LocalStorageProvider);
  });

  it("throws a clear error on partial S3/R2 configuration", () => {
    expect(() =>
      createStorageProvider({
        mode: "auto",
        s3: { bucket: "doclens-r2" },
      }),
    ).toThrow(/Incomplete S3\/R2 storage configuration/);
  });

  it("supports put, getBuffer, getStream, exists, and prefix deletion on S3/R2", async () => {
    const { client, objects } = fakeS3Client();
    const s3 = new S3StorageProvider({
      bucket: "doclens-r2",
      endpoint: "https://acct.r2.cloudflarestorage.com",
      region: "auto",
      accessKeyId: "ak_test",
      secretAccessKey: "sk_test",
      prefix: "prod",
      client,
    });

    await s3.put("u1/doc1/v1/report.pdf", Buffer.from("v1-bytes"));
    await s3.put("u1/doc1/v2/report.pdf", Buffer.from("v2-bytes"));
    await s3.put("u1/doc10/v1/other.pdf", Buffer.from("sibling-bytes"));

    expect(objects.has("prod/u1/doc1/v1/report.pdf")).toBe(true);
    expect(await s3.exists("u1/doc1")).toBe(true);
    expect(await s3.exists("u1/doc1/v1/report.pdf")).toBe(true);
    expect((await s3.getBuffer("u1/doc1/v1/report.pdf")).toString()).toBe("v1-bytes");

    const stream = await s3.getStream("u1/doc1/v2/report.pdf");
    expect(stream).toBeInstanceOf(Readable);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).toString()).toBe("v2-bytes");

    // Deleting u1/doc1 must remove both v1 and v2, without touching u1/doc10!
    await s3.deletePrefix("u1/doc1");
    expect(await s3.exists("u1/doc1")).toBe(false);
    expect(await s3.exists("u1/doc10/v1/other.pdf")).toBe(true);
  });

  it("treats blank S3 env vars as local fallback and rejects partial S3 env vars", () => {
    process.env.DATABASE_URL = "postgres://doclens:doclens@localhost:5432/doclens";
    process.env.BETTER_AUTH_SECRET = "a-very-long-secret-string-that-is-over-32-chars";
    process.env.S3_BUCKET = "";
    process.env.S3_ACCESS_KEY_ID = "";
    process.env.S3_SECRET_ACCESS_KEY = "";
    process.env.S3_ENDPOINT = "";
    resetEnvCache();
    expect(getEnv().S3_BUCKET).toBeUndefined();

    process.env.S3_BUCKET = "my-r2-bucket";
    resetEnvCache();
    expect(() => getEnv()).toThrow(/S3_ACCESS_KEY_ID is required/);
  });
});
