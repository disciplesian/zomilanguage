import { afterAll, beforeAll, describe, expect, test } from "bun:test";

/**
 * The server treats a request as signed in only when its token was signed by
 * this project's Supabase Auth keys, issued by this project, meant for signed-in
 * users and not expired. Everything else is a guest.
 */
process.env.SUPABASE_URL = "https://example-ref.supabase.co";
const ISS = "https://example-ref.supabase.co/auth/v1";
const KID = "test-kid";

const { authFromRequest } = await import("../../expo/backend/portal");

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
    });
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

  test("an anon or service token is not a signed-in person", async () => {
    expect(
      await authFromRequest(`Bearer ${await sign({ ...good(), aud: "anon", role: "anon" })}`)
    ).toBeNull();
    expect(
      await authFromRequest(`Bearer ${await sign({ ...good(), role: "service_role" })}`)
    ).toBeNull();
  });
});
