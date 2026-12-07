// The contact-resend timer only runs for a correctly signed request.
// `bun test`.
import { createHmac } from "crypto";
import { expect, test } from "bun:test";

import { verifyCronSignature } from "../../expo/backend/moderation";

const secret = "cron-secret";
const body = JSON.stringify({ job: "contact-resend" });
const sign = (raw: string, key = secret) => `sha256=${createHmac("sha256", key).update(raw).digest("hex")}`;

test("a request signed with the cron secret is accepted", async () => {
  expect(await verifyCronSignature(body, sign(body), secret)).toBe(true);
  expect(await verifyCronSignature(body, sign(body).toUpperCase().replace("SHA256=", "sha256="), secret)).toBe(true);
});

test("missing, wrong or tampered signatures are refused", async () => {
  expect(await verifyCronSignature(body, undefined, secret)).toBe(false);
  expect(await verifyCronSignature(body, "", secret)).toBe(false);
  expect(await verifyCronSignature(body, sign(body, "other"), secret)).toBe(false);
  expect(await verifyCronSignature(`${body} `, sign(body), secret)).toBe(false);
  expect(await verifyCronSignature(body, sign(body).replace("sha256=", "md5="), secret)).toBe(false);
  // Without a configured secret, nothing gets in.
  expect(await verifyCronSignature(body, sign(body, ""), "")).toBe(false);
});
