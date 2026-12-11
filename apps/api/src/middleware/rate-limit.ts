import type { RequestHandler } from "express";
import { AppError } from "@repo/common";

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

/**
 * Lightweight sliding-window IP rate limiter for expensive API endpoints
 * (disabled during Vitest runs so integration suites stay deterministic).
 */
export function rateLimit({
  windowMs,
  max,
  keyPrefix,
}: {
  windowMs: number;
  max: number;
  keyPrefix: string;
}): RequestHandler {
  const hits = new Map<string, RateLimitEntry>();
  let lastPrune = Date.now();

  return (req, res, next) => {
    if (process.env.VITEST) {
      next();
      return;
    }

    const now = Date.now();
    if (now - lastPrune > windowMs) {
      for (const [key, entry] of hits) {
        if (entry.resetAt <= now) hits.delete(key);
      }
      lastPrune = now;
    }

    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${keyPrefix}:${ip}`;
    const existing = hits.get(key);

    if (!existing || existing.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      next(new AppError(429, "RATE_LIMITED", "Too many requests. Please wait a moment and try again."));
      return;
    }

    existing.count += 1;
    next();
  };
}
