import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { getEnv, corsOrigins } from "../config/env.js";
import { getDb, type Db } from "../db/index.js";
import { account, session, user, verification } from "../db/schema.js";

function buildAuth(db: Db) {
  const env = getEnv();
  const isHttps = env.BETTER_AUTH_URL.startsWith("https://");
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: corsOrigins(env),
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    rateLimit: {
      enabled: !process.env.VITEST,
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 15 },
        "/sign-up/email": { window: 60, max: 10 },
        "/change-password": { window: 60, max: 10 },
      },
    },
    plugins: [bearer()],
    ...(isHttps
      ? {
          advanced: {
            useSecureCookies: true,
            defaultCookieAttributes: { sameSite: "none", secure: true },
          },
        }
      : {}),
  });
}

export type Auth = ReturnType<typeof buildAuth>;

let cached: { db: Db; auth: Auth } | null = null;

/**
 * Lazily builds the Better Auth instance (email+password + bearer tokens).
 * The instance is cached per database handle so tests can use an injected DB.
 */
export function getAuth(db?: Db): Auth {
  const target = db ?? getDb().db;
  if (!cached || cached.db !== target) {
    cached = { db: target, auth: buildAuth(target) };
  }
  return cached.auth;
}
