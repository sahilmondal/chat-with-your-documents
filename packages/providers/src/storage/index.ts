import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join, normalize, relative, sep } from "node:path";
import type { Readable } from "node:stream";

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
