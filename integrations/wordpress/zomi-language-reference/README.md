# Zomi Language Reference 1.1.0

Requires WordPress and PHP 7.4 or later. Copy the zomi-language-reference directory into wp-content/plugins, activate the plugin, and add [zomi_identity_reference] to a page.

Optional: define ZLR_REFERENCE_API in wp-config.php using the verified HTTPS URL of your deployed Zomi Chat /api/zomi-reference endpoint. Do not use a placeholder in production. No credentials are needed for this public reference endpoint. Without configuration or on failure the plugin displays its bundled example. Successful responses are cached for 300 seconds.

Acceptance checks: run php -l on the plugin, activate on staging, verify both languages and pending-review label, configure the verified endpoint, verify HTTP 200 and the expected record ID, test unavailable API fallback, then activate in production. Roll back by deactivating the plugin. This is reference lookup, not model inference. No training data changes.
