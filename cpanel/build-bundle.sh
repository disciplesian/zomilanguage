#!/usr/bin/env bash
# Builds the complete cPanel bundle for zomitranslator.com:
# a zip of every published file (from the live site's own site-manifest.json,
# verified by SHA-256) plus .htaccess, zomi-sync.php and a short README.
# Upload the zip's CONTENTS into public_html and extract in place.
#
# Usage: bash cpanel/build-bundle.sh [https://zomilanguage.rork.app]
set -euo pipefail

SOURCE="${1:-https://zomilanguage.rork.app}"
OUT="$(cd "$(dirname "$0")" && pwd)/zomi-cpanel-bundle"
ZIP="$(cd "$(dirname "$0")" && pwd)/zomi-cpanel-bundle.zip"

command -v jq >/dev/null || { echo "jq is required" >&2; exit 1; }

rm -rf "$OUT" "$ZIP"
mkdir -p "$OUT"

# 1. Manifest
curl -fsS "$SOURCE/site-manifest.json" -o "$OUT/site-manifest.json"

# 2. Every published file, under its install path, checksum-verified
jq -r '.files[] | [.path, (.as // .path), .sha256] | @tsv' "$OUT/site-manifest.json" |
while IFS=$'\t' read -r path dest sha; do
  mkdir -p "$OUT/$(dirname "$dest")"
  curl -fsS "$SOURCE/$path" -o "$OUT/$dest"
  echo "$sha  $OUT/$dest" | shasum -a 256 -c - >/dev/null
done
rm -f "$OUT/site-manifest.json"

# 3. Server files
cp "$(dirname "$0")/../web/public/cpanel-htaccess.txt" "$OUT/.htaccess"
cp "$(dirname "$0")/../web/public/zomi-sync.php" "$OUT/zomi-sync.php"

# 4. README
cat > "$OUT/README.txt" <<'EOF'
Zomi Translator - cPanel upload bundle for zomitranslator.com
=============================================================

One-time install (fixes the empty /privacy page and refreshes /support and /terms):

1. Log in to cPanel -> File Manager and open public_html.
2. Upload zomi-cpanel-bundle.zip, then right-click it -> Extract. Extract
   IN PLACE into public_html (so index.html sits directly in public_html).
   Agree to replace existing files.
3. Delete the zip from public_html.
4. Open https://zomitranslator.com/privacy - it should now show the privacy
   policy. Check /support and /terms too.

Keep it updated automatically (recommended):

5. cPanel -> Cron Jobs -> add a custom cron, every 15 minutes:
      /usr/local/bin/php /home/YOUR_CPANEL_USER/public_html/zomi-sync.php
   (replace YOUR_CPANEL_USER with your cPanel username; the File Manager
   shows the full path in the address bar.)
6. From then on the site updates itself whenever the official version at
   zomilanguage.rork.app changes.

The bundle already contains a current copy of the site, so steps 1-4 alone
are enough to fix the store links today.
EOF

# 5. Zip (contents at the root, hidden files included; `zip` may be absent)
( cd "$OUT" && python3 -c "import shutil; shutil.make_archive('$ZIP'[:-4], 'zip', '.')" )

echo "Bundle: $ZIP"
unzip -l "$ZIP" | tail -3
