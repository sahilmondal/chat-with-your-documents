import "./openapi.js";
import { z } from "zod";
import { DateTimeSchema } from "./common.js";

/** Better Auth `POST /api/auth/sign-up/email` request body. */
export const RegisterInputSchema = z
  .object({
    name: z.string().min(1).max(100).openapi({ example: "Ada Lovelace" }),
    email: z.string().email().max(255).openapi({ example: "ada@example.com" }),
    password: z.string().min(8).max(128).openapi({ example: "s3cure-pass" }),
  })
  .openapi("RegisterInput");
export type RegisterInput = z.infer<typeof RegisterInputSchema>;

/** Better Auth `POST /api/auth/sign-in/email` request body. */
export const LoginInputSchema = z
  .object({
    email: z.string().email().max(255).openapi({ example: "ada@example.com" }),
    password: z.string().min(1).max(128).openapi({ example: "s3cure-pass" }),
  })
  .openapi("LoginInput");
export type LoginInput = z.infer<typeof LoginInputSchema>;

export const UserSchema = z
  .object({
    id: z.string().openapi({ example: "u_01JABC" }),
    name: z.string().openapi({ example: "Ada Lovelace" }),
    email: z.string().email().openapi({ example: "ada@example.com" }),
    emailVerified: z.boolean().openapi({ example: false }),
    image: z.string().nullable().optional().openapi({ example: null }),
    createdAt: DateTimeSchema,
    updatedAt: DateTimeSchema,
  })
  .openapi("User");
export type User = z.infer<typeof UserSchema>;

export const SessionSchema = z
  .object({
    id: z.string().openapi({ example: "s_01JABC" }),
    userId: z.string().openapi({ example: "u_01JABC" }),
    token: z.string().openapi({ example: "session-token" }),
    expiresAt: DateTimeSchema,
    createdAt: DateTimeSchema,
    updatedAt: DateTimeSchema,
  })
  .openapi("Session");
export type Session = z.infer<typeof SessionSchema>;

/**
 * Better Auth sign-up/sign-in response. With the bearer plugin the same token is also
 * returned in the `set-auth-token` response header for cross-origin clients.
 */
export const AuthResponseSchema = z
  .object({
    user: UserSchema,
    session: SessionSchema,
    token: z.string().optional().openapi({ description: "Bearer token (bearer plugin)", example: "session-token" }),
  })
  .openapi("AuthResponse");
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

/** Better Auth `POST /api/auth/sign-out` response. */
export const SignOutResponseSchema = z
  .object({
    success: z.boolean().openapi({ example: true }),
  })
  .openapi("SignOutResponse");
export type SignOutResponse = z.infer<typeof SignOutResponseSchema>;

/** Better Auth `GET /api/auth/get-session` response (`null` when signed out). */
export const GetSessionResponseSchema = z
  .object({ session: SessionSchema, user: UserSchema })
  .nullable()
  .openapi("GetSessionResponse");
export type GetSessionResponse = z.infer<typeof GetSessionResponseSchema>;
