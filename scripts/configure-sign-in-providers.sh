#!/usr/bin/env bash
# Turns on Google, Apple and Facebook sign-in in the project's Supabase from
# provider keys passed as environment variables. Any provider whose values are
# empty is skipped. Never prints a secret value.
#
# Inputs (all optional): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
#   FACEBOOK_APP_ID, FACEBOOK_APP_SECRET,
#   APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_SERVICES_ID, APPLE_P8
set -euo pipefail

trim() { printf %s "${1:-}" | tr -d '[:space:]'; }
done_any=0

if [ -n "$(trim "${GOOGLE_CLIENT_ID:-}")" ] && [ -n "$(trim "${GOOGLE_CLIENT_SECRET:-}")" ]; then
  trim "$GOOGLE_CLIENT_SECRET" | rork env set GOOGLE_CLIENT_SECRET --secret -e all >/dev/null
  rork supabase auth config set external_google_enabled=true \
    "external_google_client_id=$(trim "$GOOGLE_CLIENT_ID")" \
    'external_google_secret=env(GOOGLE_CLIENT_SECRET)' >/dev/null
  echo "google: enabled"; done_any=1
else
  echo "google: skipped (no values)"
fi

if [ -n "$(trim "${FACEBOOK_APP_ID:-}")" ] && [ -n "$(trim "${FACEBOOK_APP_SECRET:-}")" ]; then
  trim "$FACEBOOK_APP_SECRET" | rork env set FACEBOOK_APP_SECRET --secret -e all >/dev/null
  rork supabase auth config set external_facebook_enabled=true \
    "external_facebook_client_id=$(trim "$FACEBOOK_APP_ID")" \
    'external_facebook_secret=env(FACEBOOK_APP_SECRET)' >/dev/null
  echo "facebook: enabled"; done_any=1
else
  echo "facebook: skipped (no values)"
fi

if [ -n "$(trim "${APPLE_TEAM_ID:-}")" ] && [ -n "$(trim "${APPLE_KEY_ID:-}")" ] \
  && [ -n "$(trim "${APPLE_SERVICES_ID:-}")" ] && [ -n "$(trim "${APPLE_P8:-}")" ]; then
  workdir="$(mktemp -d)"; trap 'rm -rf "$workdir"' EXIT
  # Rebuild the PEM even if line breaks were lost when pasting.
  body="$(printf %s "$APPLE_P8" | sed -e 's/-----BEGIN PRIVATE KEY-----//' -e 's/-----END PRIVATE KEY-----//' | tr -d '[:space:]')"
  { echo "-----BEGIN PRIVATE KEY-----"; printf %s "$body" | fold -w 64; echo; echo "-----END PRIVATE KEY-----"; } > "$workdir/key.p8"
  chmod 600 "$workdir/key.p8"
  # Apple client secret: ES256 JWT, valid ~180 days (Apple's maximum is 6 months).
  APPLE_TEAM_ID="$(trim "$APPLE_TEAM_ID")" APPLE_KEY_ID="$(trim "$APPLE_KEY_ID")" \
  APPLE_SERVICES_ID="$(trim "$APPLE_SERVICES_ID")" KEYFILE="$workdir/key.p8" python3 - <<'PY' | rork env set APPLE_CLIENT_SECRET --secret -e all >/dev/null
import base64, json, os, subprocess, sys, time
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
now = int(time.time())
header = {"alg": "ES256", "kid": os.environ["APPLE_KEY_ID"], "typ": "JWT"}
claims = {"iss": os.environ["APPLE_TEAM_ID"], "iat": now, "exp": now + 180 * 86400,
          "aud": "https://appleid.apple.com", "sub": os.environ["APPLE_SERVICES_ID"]}
signing_input = (b64(json.dumps(header, separators=(",", ":")).encode()) + "." +
                 b64(json.dumps(claims, separators=(",", ":")).encode())).encode()
der = subprocess.run(["openssl", "dgst", "-sha256", "-sign", os.environ["KEYFILE"]],
                     input=signing_input, capture_output=True, check=True).stdout
# DER ECDSA signature -> raw r||s (64 bytes)
def read_int(buf, i):
    assert buf[i] == 0x02; ln = buf[i + 1]; v = buf[i + 2:i + 2 + ln]
    return v.lstrip(b"\x00").rjust(32, b"\x00"), i + 2 + ln
i = 2 if der[1] < 0x80 else 3
r, i = read_int(der, i); s, _ = read_int(der, i)
sys.stdout.write(signing_input.decode() + "." + b64(r + s))
PY
  rork supabase auth config set external_apple_enabled=true \
    "external_apple_client_id=$(trim "$APPLE_SERVICES_ID"),com.zomitranslator.ios" \
    'external_apple_secret=env(APPLE_CLIENT_SECRET)' >/dev/null
  echo "apple: enabled (web key renews in 180 days)"; done_any=1
else
  echo "apple: skipped (missing values)"
fi

[ "$done_any" = 1 ] && rork supabase auth config get external 2>/dev/null | grep -E '"?external_(google|apple|facebook)_enabled' || true
