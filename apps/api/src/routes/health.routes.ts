import { Router } from "express";
import { sql } from "drizzle-orm";
import { HealthResponseSchema } from "@repo/common";
import { reqDb } from "../lib/context.js";
import { asyncHandler } from "../middleware/error.js";

export const healthRouter: Router = Router();

healthRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    let db: "up" | "down" = "up";
    try {
      await reqDb(req).execute(sql`SELECT 1`);
    } catch {
      db = "down";
    }
    res.json(HealthResponseSchema.parse({ status: "ok", db }));
  }),
);
