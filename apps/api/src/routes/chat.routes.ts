import { Router } from "express";
import { z } from "zod";
import {
  AppError,
  CreateSessionSchema,
  SendMessageSchema,
  UpdateSessionSchema,
} from "@repo/common";
import { currentUser, requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error.js";
import { reqAi, reqDb } from "../lib/context.js";
import {
  createSession,
  deleteSession,
  getSessionDetail,
  listSessions,
  sendMessageStream,
  updateSession,
  type StreamEvent,
} from "../services/chat.service.js";

export const chatRouter: Router = Router();
chatRouter.use(asyncHandler(requireAuth));

const IdParam = z.object({ id: z.string().uuid() });
const sse = (ev: StreamEvent | { type: "error"; code: string; message: string }): string =>
  `data: ${JSON.stringify(ev)}\n\n`;

chatRouter.get(
  "/sessions",
  asyncHandler(async (req, res) => {
    res.json(await listSessions(reqDb(req), currentUser(req).id));
  }),
);

chatRouter.post(
  "/sessions",
  asyncHandler(async (req, res) => {
    const body = CreateSessionSchema.parse(req.body ?? {});
    res.status(201).json(await createSession(reqDb(req), currentUser(req).id, body));
  }),
);

chatRouter.get(
  "/sessions/:id",
  asyncHandler(async (req, res) => {
    const { id } = IdParam.parse(req.params);
    res.json(await getSessionDetail(reqDb(req), currentUser(req).id, id));
  }),
);

chatRouter.patch(
  "/sessions/:id",
  asyncHandler(async (req, res) => {
    const { id } = IdParam.parse(req.params);
    const body = UpdateSessionSchema.parse(req.body ?? {});
    res.json(await updateSession(reqDb(req), currentUser(req).id, id, body));
  }),
);

chatRouter.delete(
  "/sessions/:id",
  asyncHandler(async (req, res) => {
    const { id } = IdParam.parse(req.params);
    await deleteSession(reqDb(req), currentUser(req).id, id);
    res.status(204).end();
  }),
);

chatRouter.post(
  "/sessions/:id/messages",
  asyncHandler(async (req, res, next) => {
    const { id } = IdParam.parse(req.params);
    const body = SendMessageSchema.parse(req.body ?? {});
    const stream = sendMessageStream(
      { db: reqDb(req), ai: reqAi(req) },
      { userId: currentUser(req).id, sessionId: id, content: body.content, documentIds: body.documentIds },
    );
    // Pull the first event before committing to SSE so early failures keep HTTP status codes.
    let first;
    try {
      first = await stream.next();
    } catch (err) {
      next(err);
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    try {
      if (!first.done) res.write(sse(first.value));
      for await (const ev of stream) res.write(sse(ev));
      res.end();
    } catch (err) {
      const payload =
        err instanceof AppError
          ? { code: err.code, message: err.message }
          : { code: "INTERNAL_ERROR", message: "Stream failed" };
      if (!res.writableEnded) {
        res.write(sse({ type: "error", ...payload }));
        res.end();
      }
    }
  }),
);
