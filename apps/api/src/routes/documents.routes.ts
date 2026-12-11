import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import {
  BadRequestError,
  MAX_FILE_SIZE_BYTES,
  NotFoundError,
  UploadDocumentInputSchema,
} from "@repo/common";
import { currentUser, requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error.js";
import { reqAi, reqDb, reqQueue, reqStorage } from "../lib/context.js";
import {
  deleteDocument,
  getDocumentDetail,
  getVersionChunks,
  getVersionFile,
  listDocuments,
} from "../services/documents.service.js";
import { ingestNewDocument, ingestNewVersion } from "../services/ingestion.service.js";

export const documentsRouter: Router = Router();
documentsRouter.use(asyncHandler(requireAuth));

// MIME is validated in the ingestion service (better 400s than multer errors).
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_SIZE_BYTES } });

const IdParam = z.object({ id: z.string().uuid() });
const FileParam = z.object({ id: z.string().uuid(), versionId: z.string().uuid() });
const ChunksQuery = z.object({
  versionId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

documentsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await listDocuments(reqDb(req), currentUser(req).id));
  }),
);

documentsRouter.post(
  "/",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new BadRequestError("Multipart field 'file' is required");
    const fields = UploadDocumentInputSchema.parse(req.body ?? {});
    const detail = await ingestNewDocument(
      {
        userId: currentUser(req).id,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        buffer: req.file.buffer,
        title: fields.title,
        replaceExisting: fields.replaceExisting,
      },
      { db: reqDb(req), ai: reqAi(req), storage: reqStorage(req), queue: reqQueue(req) },
    );
    res.status(201).json(detail);
  }),
);

documentsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = IdParam.parse(req.params);
    res.json(await getDocumentDetail(reqDb(req), currentUser(req).id, id));
  }),
);

documentsRouter.post(
  "/:id/versions",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const { id } = IdParam.parse(req.params);
    if (!req.file) throw new BadRequestError("Multipart field 'file' is required");
    const detail = await ingestNewVersion(
      {
        userId: currentUser(req).id,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        buffer: req.file.buffer,
      },
      id,
      { db: reqDb(req), ai: reqAi(req), storage: reqStorage(req), queue: reqQueue(req) },
    );
    res.status(201).json(detail);
  }),
);

documentsRouter.get(
  "/:id/chunks",
  asyncHandler(async (req, res) => {
    const { id } = IdParam.parse(req.params);
    const query = ChunksQuery.parse(req.query);
    res.json(await getVersionChunks(reqDb(req), currentUser(req).id, id, query));
  }),
);

documentsRouter.get(
  "/:id/versions/:versionId/file",
  asyncHandler(async (req, res) => {
    const { id, versionId } = FileParam.parse(req.params);
    const userId = currentUser(req).id;
    const file = await getVersionFile(reqDb(req), userId, id, versionId);
    const storage = reqStorage(req);
    try {
      const stream = await storage.getStream(file.storagePath);
      const safeName =
        file.fileName
          .replace(/[\r\n\x00-\x1f\x7f"\\;]/g, "_")
          .trim() || "document";
      const encodedName = encodeURIComponent(safeName);
      res.setHeader("Content-Type", file.mimeType);
      res.setHeader("Content-Length", String(file.fileSize));
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeName.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodedName}`,
      );
      stream.pipe(res);
    } catch {
      throw new NotFoundError("File not found in storage");
    }
  }),
);

documentsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = IdParam.parse(req.params);
    const userId = currentUser(req).id;
    await deleteDocument(reqDb(req), reqStorage(req), userId, id);
    res.status(204).end();
  }),
);
