import "./openapi.js";
import { z } from "zod";

export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: "NOT_FOUND" }),
      message: z.string().openapi({ example: "Document not found" }),
    }),
  })
  .openapi("ErrorResponse");
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

export const HealthResponseSchema = z
  .object({
    status: z.literal("ok").openapi({ example: "ok" }),
    db: z.enum(["up", "down"]).openapi({ example: "up" }),
  })
  .openapi("HealthResponse");
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const PaginatedMetaSchema = z
  .object({
    page: z.number().int().min(1).openapi({ example: 1 }),
    pageSize: z.number().int().min(1).openapi({ example: 50 }),
    total: z.number().int().min(0).openapi({ example: 128 }),
  })
  .openapi("PaginatedMeta");
export type PaginatedMeta = z.infer<typeof PaginatedMetaSchema>;

/** ISO-8601 timestamps are serialized as strings at the API boundary. */
export const DateTimeSchema = z.string().openapi({ format: "date-time", example: "2026-01-15T10:30:00.000Z" });
