import { OpenAPIRegistry, OpenApiGeneratorV3, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import {
  AuthResponseSchema,
  ChatMessageSchema,
  ChatSessionSchema,
  ChunksResponseSchema,
  CitationSchema,
  CreateSessionSchema,
  DocumentDetailSchema,
  DocumentListItemSchema,
  ErrorResponseSchema,
  GetSessionResponseSchema,
  HealthResponseSchema,
  LoginInputSchema,
  RegisterInputSchema,
  SendMessageSchema,
  SessionDetailSchema,
  SignOutResponseSchema,
  SseCitationsSchema,
  SseDeltaSchema,
  SseDoneSchema,
  UpdateSessionSchema,
  UploadResponseSchema,
} from "@repo/common";

extendZodWithOpenApi(z);

export type OpenApiDocument = ReturnType<OpenApiGeneratorV3["generateDocument"]>;

/**
 * Builds the OpenAPI 3.0 document from `@repo/common` schemas. Pure offline
 * function (no DB, no env): used by `GET /openapi.json` and `openapi:generate`.
 */
export function buildOpenApiDocument(): OpenApiDocument {
  const registry = new OpenAPIRegistry();

  registry.registerComponent("securitySchemes", "bearerAuth", {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
    description: "Better Auth bearer token (also returned in the `set-auth-token` response header)",
  });
  registry.registerComponent("securitySchemes", "cookieAuth", {
    type: "apiKey",
    in: "cookie",
    name: "better-auth.session_token",
  });
  const secured: { [name: string]: string[] }[] = [{ bearerAuth: [] }, { cookieAuth: [] }];
  const err = (description: string) => ({
    description,
    content: { "application/json": { schema: ErrorResponseSchema } },
  });

  const DocId = z.string().uuid().openapi({ param: { name: "id", in: "path" }, example: "3fa85f64-5717-4562-b3fc-2c963f66afa6" });
  const VersionId = z.string().uuid().openapi({ param: { name: "versionId", in: "path" } });
  const SessionId = z.string().uuid().openapi({ param: { name: "id", in: "path" } });

  // Health
  registry.registerPath({
    method: "get",
    path: "/api/health",
    description: "Health + DB readiness check",
    responses: { 200: { description: "OK", content: { "application/json": { schema: HealthResponseSchema } } } },
  });

  // Better Auth (mounted via toNodeHandler)
  const tokenHeader = { "set-auth-token": { description: "Bearer token for cross-origin clients", schema: { type: "string" as const } } };
  registry.registerPath({
    method: "post",
    path: "/api/auth/sign-up/email",
    description: "Register with email + password",
    request: { body: { content: { "application/json": { schema: RegisterInputSchema } } } },
    responses: {
      200: { description: "Registered", headers: tokenHeader, content: { "application/json": { schema: AuthResponseSchema } } },
      400: err("Validation error"),
      409: err("Email already registered"),
    },
  });
  registry.registerPath({
    method: "post",
    path: "/api/auth/sign-in/email",
    description: "Sign in with email + password",
    request: { body: { content: { "application/json": { schema: LoginInputSchema } } } },
    responses: {
      200: { description: "Signed in", headers: tokenHeader, content: { "application/json": { schema: AuthResponseSchema } } },
      400: err("Validation error"),
      401: err("Invalid credentials"),
    },
  });
  registry.registerPath({
    method: "post",
    path: "/api/auth/sign-out",
    description: "Sign out (invalidates session, clears cookie)",
    security: secured,
    responses: {
      200: { description: "Signed out", content: { "application/json": { schema: SignOutResponseSchema } } },
    },
  });
  registry.registerPath({
    method: "get",
    path: "/api/auth/get-session",
    description: "Current session + user (null when signed out)",
    responses: {
      200: { description: "Session", content: { "application/json": { schema: GetSessionResponseSchema } } },
    },
  });

  // Documents
  registry.registerPath({
    method: "get",
    path: "/api/documents",
    description: "List the caller's documents with active version + version count",
    security: secured,
    responses: {
      200: { description: "Documents", content: { "application/json": { schema: z.array(DocumentListItemSchema) } } },
      401: err("Unauthorized"),
    },
  });
  const fileField = z.string().openapi({ format: "binary", description: "PDF, CSV, DOCX, MD, or TXT (max 25MB)" });
  registry.registerPath({
    method: "post",
    path: "/api/documents",
    description: "Upload a document (multipart `file` + optional `title`, `replaceExisting`)",
    security: secured,
    request: {
      body: {
        content: {
          "multipart/form-data": {
            schema: z.object({ file: fileField, title: z.string().optional(), replaceExisting: z.string().optional() }),
          },
        },
      },
    },
    responses: {
      201: { description: "Created", content: { "application/json": { schema: UploadResponseSchema } } },
      400: err("Validation error"),
      401: err("Unauthorized"),
      413: err("File too large"),
    },
  });
  registry.registerPath({
    method: "get",
    path: "/api/documents/{id}",
    description: "Document detail with active version summary/topics/questions + version history",
    security: secured,
    request: { params: z.object({ id: DocId }) },
    responses: {
      200: { description: "Detail", content: { "application/json": { schema: DocumentDetailSchema } } },
      401: err("Unauthorized"),
      404: err("Not found"),
    },
  });
  registry.registerPath({
    method: "post",
    path: "/api/documents/{id}/versions",
    description: "Upload a new version (atomically supersedes the old one once indexed)",
    security: secured,
    request: {
      params: z.object({ id: DocId }),
      body: { content: { "multipart/form-data": { schema: z.object({ file: fileField }) } } },
    },
    responses: {
      201: { description: "Created", content: { "application/json": { schema: UploadResponseSchema } } },
      400: err("Validation error"),
      401: err("Unauthorized"),
      404: err("Not found"),
      413: err("File too large"),
    },
  });
  registry.registerPath({
    method: "get",
    path: "/api/documents/{id}/chunks",
    description: "Indexed chunks for the active version (or `?versionId=`) without embeddings",
    security: secured,
    request: {
      params: z.object({ id: DocId }),
      query: z.object({
        versionId: z.string().uuid().optional().openapi({ param: { name: "versionId", in: "query" } }),
        page: z.coerce.number().int().min(1).optional().openapi({ param: { name: "page", in: "query" }, example: 1 }),
        pageSize: z.coerce.number().int().min(1).max(100).optional().openapi({ param: { name: "pageSize", in: "query" }, example: 50 }),
      }),
    },
    responses: {
      200: { description: "Chunks", content: { "application/json": { schema: ChunksResponseSchema } } },
      401: err("Unauthorized"),
      404: err("Not found"),
    },
  });
  registry.registerPath({
    method: "get",
    path: "/api/documents/{id}/versions/{versionId}/file",
    description: "Download/stream the original uploaded file",
    security: secured,
    request: { params: z.object({ id: DocId, versionId: VersionId }) },
    responses: {
      200: {
        description: "File bytes",
        content: { "application/octet-stream": { schema: z.string().openapi({ format: "binary" }) } },
      },
      401: err("Unauthorized"),
      404: err("Not found"),
    },
  });
  registry.registerPath({
    method: "delete",
    path: "/api/documents/{id}",
    description: "Hard-delete the document, all versions, chunks, and stored files",
    security: secured,
    request: { params: z.object({ id: DocId }) },
    responses: { 204: { description: "Deleted" }, 401: err("Unauthorized"), 404: err("Not found") },
  });

  // Chat
  registry.registerPath({
    method: "get",
    path: "/api/chat/sessions",
    description: "List the caller's chat sessions",
    security: secured,
    responses: {
      200: { description: "Sessions", content: { "application/json": { schema: z.array(ChatSessionSchema) } } },
      401: err("Unauthorized"),
    },
  });
  registry.registerPath({
    method: "post",
    path: "/api/chat/sessions",
    description: "Create a chat session (optional title + document scope)",
    security: secured,
    request: { body: { content: { "application/json": { schema: CreateSessionSchema } } } },
    responses: {
      201: { description: "Created", content: { "application/json": { schema: ChatSessionSchema } } },
      400: err("Validation error"),
      401: err("Unauthorized"),
    },
  });
  registry.registerPath({
    method: "get",
    path: "/api/chat/sessions/{id}",
    description: "Session + messages with stored citations",
    security: secured,
    request: { params: z.object({ id: SessionId }) },
    responses: {
      200: { description: "Detail", content: { "application/json": { schema: SessionDetailSchema } } },
      401: err("Unauthorized"),
      404: err("Not found"),
    },
  });
  registry.registerPath({
    method: "patch",
    path: "/api/chat/sessions/{id}",
    description: "Update session title or document filter",
    security: secured,
    request: {
      params: z.object({ id: SessionId }),
      body: { content: { "application/json": { schema: UpdateSessionSchema } } },
    },
    responses: {
      200: { description: "Updated", content: { "application/json": { schema: ChatSessionSchema } } },
      400: err("Validation error"),
      401: err("Unauthorized"),
      404: err("Not found"),
    },
  });
  registry.registerPath({
    method: "delete",
    path: "/api/chat/sessions/{id}",
    description: "Hard-delete the session and its messages",
    security: secured,
    request: { params: z.object({ id: SessionId }) },
    responses: { 204: { description: "Deleted" }, 401: err("Unauthorized"), 404: err("Not found") },
  });
  registry.registerPath({
    method: "post",
    path: "/api/chat/sessions/{id}/messages",
    description:
      "Send a prompt; streams SSE `citations` -> `delta`* -> `done` events (see SseCitations/SseDelta/SseDone components)",
    security: secured,
    request: {
      params: z.object({ id: SessionId }),
      body: { content: { "application/json": { schema: SendMessageSchema } } },
    },
    responses: {
      200: {
        description: "SSE stream",
        content: { "text/event-stream": { schema: z.string().openapi({ description: "SSE event stream" }) } },
      },
      400: err("Validation error"),
      401: err("Unauthorized"),
      404: err("Not found"),
    },
  });

  // Referenced component schemas (citations + message detail used by the streaming client).
  registry.register("Citation", CitationSchema);
  registry.register("ChatMessage", ChatMessageSchema);
  registry.register("SseCitations", SseCitationsSchema);
  registry.register("SseDelta", SseDeltaSchema);
  registry.register("SseDone", SseDoneSchema);

  return new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: "3.0.0",
    info: { title: "DocLens API", version: "1.0.0", description: "Chat with your documents (RAG over user uploads)" },
    servers: [{ url: "http://localhost:3001", description: "Local dev" }],
  });
}
