import type { NextFunction, Request, RequestHandler, Response } from "express";
import { MulterError } from "multer";
import { AppError } from "@repo/common";

interface ZodIssueLike {
  path: (string | number)[];
  message: string;
}

// Schemas live in @repo/common (its own zod copy), so detect ZodError structurally.
function asZodError(err: unknown): { issues: ZodIssueLike[] } | null {
  if (typeof err !== "object" || err === null) return null;
  const e = err as { name?: unknown; issues?: unknown };
  if (e.name !== "ZodError" || !Array.isArray(e.issues)) return null;
  return e as { issues: ZodIssueLike[] };
}

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

/** Wraps async route handlers so rejections reach the error middleware. */
export function asyncHandler(fn: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  if (err instanceof MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const code = err.code === "LIMIT_FILE_SIZE" ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST";
    res.status(status).json({ error: { code, message: err.message } });
    return;
  }
  const zodErr = asZodError(err);
  if (zodErr) {
    const first = zodErr.issues[0];
    res.status(400).json({
      error: {
        code: "BAD_REQUEST",
        message: first ? `${first.path.join(".") || "body"}: ${first.message}` : "Validation failed",
      },
    });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
}
