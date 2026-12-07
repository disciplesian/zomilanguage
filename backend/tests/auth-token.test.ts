import { afterAll, beforeAll, describe, expect, test } from "bun:test";

/**
 * The server treats a request as signed in only when its token was signed by
 * this project's Supabase Auth keys, issued by this project, meant for signed-in
 * users and not expired. Everything else is a guest.
 */
process.env.SUPABASE_URL = "https://example-ref.supabase.co";
const ISS = "https://example-ref.supabase.co/auth/v1";
const KID = "test-kid";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";

const { authFromRequest, isConfirmedSuperAdmin, signedInRecently, capabilitiesFor } = await import(
  "../../expo/backend/portal"
);

// Auth admin API answers, by user id, for the super admin check.
const adminUsers = new Map<string, unknown>();

const enc = (v: unknown) =>
  Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

let realKeys: CryptoKeyPair;
let otherKeys: CryptoKeyPair;
const realFetch = globalThis.fetch;

async function sign(
  claims: Record<string, unknown>,
  opts: { keys?: CryptoKeyPair; kid?: string; alg?: string } = {}
): Promise<string> {
  const head = enc({ alg: opts.alg ?? "ES256", kid: opts.kid ?? KID, typ: "JWT" });
  const body = enc(claims);
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    (opts.keys ?? realKeys).privateKey,
    new TextEncoder().encode(`${head}.${body}`)
  );
  return `${head}.${body}.${Buffer.from(sig).toString("base64url")}`;
}

const good = () => ({
  sub: "11111111-2222-3333-4444-555555555555",
  email: "person@example.com",
  iss: ISS,
  aud: "authenticated",
  role: "authenticated",
  exp: Math.floor(Date.now() / 1000) + 3600,
  user_metadata: { full_name: "Test Person" },
});

beforeAll(async () => {
  realKeys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  otherKeys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const jwk = await crypto.subtle.exportKey("jwk", realKeys.publicKey);
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === `${ISS}/.well-known/jwks.json`) {
      return new Response(JSON.stringify({ keys: [{ ...jwk, kid: KID, alg: "ES256" }] }));
    }
    const adminPrefix = `${ISS}/admin/users/`;
    if (url.startsWith(adminPrefix)) {
      const user = adminUsers.get(decodeURIComponent(url.slice(adminPrefix.length)));
      if (user) return new Response(JSON.stringify(user));
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = realFetch;
});

describe("sign-in token check", () => {
  test("a real token from this project signs the person in", async () => {
    const auth = await authFromRequest(`Bearer ${await sign(good())}`);
    expect(auth).toEqual({
      userId: "11111111-2222-3333-4444-555555555555",
      email: "person@example.com",
      name: "Test Person",
      signedInAt: null,
    });
  });

  test("the sign-in time comes from the token's amr, for recent sign-in checks", async () => {
    const now = Math.floor(Date.now() / 1000);
    const fresh = await authFromRequest(
      `Bearer ${await sign({ ...good(), amr: [{ method: "oauth", timestamp: now - 60 }] })}`
    );
    expect(fresh?.signedInAt).toBe(now - 60);
    expect(signedInRecently(fresh!)).toBe(true);
    const stale = await authFromRequest(
      `Bearer ${await sign({ ...good(), amr: [{ method: "oauth", timestamp: now - 30 * 86400 }] })}`
    );
    expect(signedInRecently(stale!)).toBe(false);
    // No amr at all can't prove a recent sign-in.
    expect(signedInRecently((await authFromRequest(`Bearer ${await sign(good())}`))!)).toBe(false);
  });

  test("no header or a malformed token is a guest", async () => {
    expect(await authFromRequest(undefined)).toBeNull();
    expect(await authFromRequest("Bearer not-a-jwt")).toBeNull();
  });

  test("a token signed with someone else's key is refused", async () => {
    expect(await authFromRequest(`Bearer ${await sign(good(), { keys: otherKeys })}`)).toBeNull();
  });

  test("a token with a changed payload is refused", async () => {
    const [h, , s] = (await sign(good())).split(".");
    const forged = enc({ ...good(), sub: "someone-else" });
    expect(await authFromRequest(`Bearer ${h}.${forged}.${s}`)).toBeNull();
  });

  test("an unsigned (alg none) or HMAC token is refused", async () => {
    const none = `${enc({ alg: "none", kid: KID })}.${enc(good())}.`;
    expect(await authFromRequest(`Bearer ${none}`)).toBeNull();
    expect(await authFromRequest(`Bearer ${await sign(good(), { alg: "HS256" })}`)).toBeNull();
  });

  test("an unknown key id is refused", async () => {
    expect(await authFromRequest(`Bearer ${await sign(good(), { kid: "other" })}`)).toBeNull();
  });

  test("an expired token is refused", async () => {
    const claims = { ...good(), exp: Math.floor(Date.now() / 1000) - 10 };
    expect(await authFromRequest(`Bearer ${await sign(claims)}`)).toBeNull();
  });

  test("a token from another Supabase project is refused", async () => {
    const claims = { ...good(), iss: "https://attacker.supabase.co/auth/v1" };
    expect(await authFromRequest(`Bearer ${await sign(claims)}`)).toBeNull();
  });

  test("each role gets only its own tools", () => {
    expect(capabilitiesFor("user")).toEqual([]);
    expect(capabilitiesFor("viewer")).toEqual(["view"]);
    expect(capabilitiesFor("editor")).toEqual(["view", "content"]);
    expect(capabilitiesFor("moderator")).toEqual(["view", "moderate"]);
    expect(capabilitiesFor("admin")).not.toContain("super");
    expect(capabilitiesFor("superadmin")).toContain("super");
    expect(capabilitiesFor("owner")).toEqual([]);
  });

  test("an anon or service token is not a signed-in person", async () => {
    expect(
      await authFromRequest(`Bearer ${await sign({ ...good(), aud: "anon", role: "anon" })}`)
    ).toBeNull();
    expect(
      await authFromRequest(`Bearer ${await sign({ ...good(), role: "service_role" })}`)
    ).toBeNull();
  });
});

describe("super admin check", () => {
  const SUPER = "sianpu@zomi.net";
  const google = (data: Record<string, unknown>) => ({ provider: "google", identity_data: data });
  const auth = (userId: string, email = SUPER) => ({ userId, email, name: "", signedInAt: null });

  test("a verified zomi.net Workspace Google identity is the super admin", async () => {
    adminUsers.set("ok", {
      email: SUPER,
      identities: [google({ email: SUPER, email_verified: true, custom_claims: { hd: "zomi.net" } })],
    });
    expect(await isConfirmedSuperAdmin(auth("ok"))).toBe(true);
  });

  test("Apple, Facebook, email, unverified or non-Workspace sign-ins are not", async () => {
    const cases: [string, unknown][] = [
      ["apple", { email: SUPER, identities: [{ provider: "apple", identity_data: { email: SUPER, email_verified: true } }] }],
      ["facebook", { email: SUPER, identities: [{ provider: "facebook", identity_data: { email: SUPER, email_verified: true } }] }],
      ["email", { email: SUPER, identities: [{ provider: "email", identity_data: { email: SUPER, email_verified: true } }] }],
      ["unverified", { email: SUPER, identities: [google({ email: SUPER, email_verified: false, custom_claims: { hd: "zomi.net" } })] }],
      ["no-hd", { email: SUPER, identities: [google({ email: SUPER, email_verified: true })] }],
      ["other-hd", { email: SUPER, identities: [google({ email: SUPER, email_verified: true, custom_claims: { hd: "evil.com" } })] }],
      ["other-google", { email: SUPER, identities: [google({ email: "x@zomi.net", email_verified: true, custom_claims: { hd: "zomi.net" } })] }],
    ];
    for (const [id, user] of cases) {
      adminUsers.set(id, user);
      expect(await isConfirmedSuperAdmin(auth(id))).toBe(false);
    }
  });

  test("any other address is never looked up, and an unknown account is not the super admin", async () => {
    adminUsers.set("gmail", {
      email: "sianpu@gmail.com",
      identities: [google({ email: "sianpu@gmail.com", email_verified: true, custom_claims: { hd: "zomi.net" } })],
    });
    expect(await isConfirmedSuperAdmin(auth("gmail", "sianpu@gmail.com"))).toBe(false);
    expect(await isConfirmedSuperAdmin(auth("missing"))).toBe(false);
  });
});
