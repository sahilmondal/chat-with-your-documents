import type { NextFunction, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { UnauthorizedError } from "@repo/common";
import { reqAuth } from "../lib/context.js";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Resolves the Better Auth session (cookie or Bearer token) and attaches `req.user`. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const session = await reqAuth(req).api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session?.user) {
    next(new UnauthorizedError());
    return;
  }
  req.user = { id: session.user.id, email: session.user.email, name: session.user.name };
  next();
}

/** Use after requireAuth when the handler needs a non-optional user. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw new UnauthorizedError();
  return req.user;
}
