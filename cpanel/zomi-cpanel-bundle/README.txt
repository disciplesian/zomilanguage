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
