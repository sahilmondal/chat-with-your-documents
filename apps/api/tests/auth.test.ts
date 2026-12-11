import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/index.js";
import { authHeader, closeTestDb, getTestDb, signUp, testContext, truncateAll, type TestContext } from "./helpers.js";

describe("better-auth session guard", () => {
  let ctx: TestContext;
  let db: Db;
  beforeAll(async () => {
    ctx = await testContext();
    db = await getTestDb();
  });
  afterAll(closeTestDb);
  beforeEach(async () => {
    await truncateAll(db);
  });

  it("rejects unauthenticated requests with 401 JSON errors", async () => {
    for (const [method, path] of [
      ["get", "/api/documents"],
      ["post", "/api/documents"],
      ["get", "/api/chat/sessions"],
      ["post", "/api/chat/sessions"],
    ] as const) {
      const res = await ctx.agent[method](path);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    }
  });

  it("rejects forged tokens", async () => {
    const res = await ctx.agent.get("/api/documents").set(authHeader("bogus-token"));
    expect(res.status).toBe(401);
  });

  it("sign-up -> sign-in -> get-session -> sign-out roundtrip", async () => {
    const email = "roundtrip@example.com";
    const up = await ctx.agent.post("/api/auth/sign-up/email").send({ name: "RT", email, password: "password-123" });
    expect(up.status).toBe(200);
    expect(up.headers["set-auth-token"]).toBeTruthy();
    expect(up.body.user.email).toBe(email);

    const dup = await ctx.agent.post("/api/auth/sign-up/email").send({ name: "RT", email, password: "password-123" });
    expect(dup.status).toBe(422); // better-auth: email already in use

    const bad = await ctx.agent.post("/api/auth/sign-in/email").send({ email, password: "wrong-password" });
    expect(bad.status).toBe(401);

    const { token } = await signUp(ctx.agent, "session@example.com");
    const session = await ctx.agent.get("/api/auth/get-session").set(authHeader(token));
    expect(session.status).toBe(200);
    expect(session.body.user.email).toBe("session@example.com");

    const out = await ctx.agent.post("/api/auth/sign-out").set(authHeader(token));
    expect(out.status).toBe(200);
    const gone = await ctx.agent.get("/api/auth/get-session").set(authHeader(token));
    expect(gone.status).toBe(200);
    expect(gone.body).toBeNull();
  });

  it("accepts Bearer tokens on protected routes", async () => {
    const { token } = await signUp(ctx.agent);
    const res = await ctx.agent.get("/api/documents").set(authHeader(token));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("updates display name and changes password", async () => {
    const email = "profile@example.com";
    const { token } = await signUp(ctx.agent, email);

    const rename = await ctx.agent
      .post("/api/auth/update-user")
      .set(authHeader(token))
      .send({ name: "Ada Updated" });
    expect(rename.status).toBe(200);

    const afterRename = await ctx.agent.get("/api/auth/get-session").set(authHeader(token));
    expect(afterRename.body.user.name).toBe("Ada Updated");

    const badPass = await ctx.agent
      .post("/api/auth/change-password")
      .set(authHeader(token))
      .send({ currentPassword: "wrong-password", newPassword: "new-password-456" });
    expect(badPass.status).toBe(400);

    const changed = await ctx.agent
      .post("/api/auth/change-password")
      .set(authHeader(token))
      .send({ currentPassword: "password-123", newPassword: "new-password-456", revokeOtherSessions: true });
    expect(changed.status).toBe(200);

    const oldSignIn = await ctx.agent
      .post("/api/auth/sign-in/email")
      .send({ email, password: "password-123" });
    expect(oldSignIn.status).toBe(401);

    const newSignIn = await ctx.agent
      .post("/api/auth/sign-in/email")
      .send({ email, password: "new-password-456" });
    expect(newSignIn.status).toBe(200);
  });
});
