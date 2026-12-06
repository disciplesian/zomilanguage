"""Updates the 4 bundled legal-page copies for sign-in through Google, Apple and
Facebook, and adds a data-deletion section (anchor #delete, required by Facebook).
Idempotent: running it again changes nothing."""
import json

FILES = [
    "web/src/content/info-pages.json",
    "ios/ZomiTranslator/info-pages.json",
    "android/app/src/main/assets/info-pages.json",
    "expo/constants/infoPages.json",
]

ACCOUNT_OLD = "Account information (optional). If you sign in, we receive from your sign-in provider"
ACCOUNT_NEW = (
    "Account information (optional). You can sign in with Google, Apple or Facebook. "
    "When you do, we receive from that provider your user identifier, email address and, if you allow it, "
    "your name and profile picture. If you use Apple's \"Hide My Email\", we receive a private relay address instead. "
    "We never receive your password, and we don't post anything to your accounts."
)
PROVIDER_OLD = "The sign-in provider you choose handles optional sign-in."
PROVIDER_NEW = "Google, Apple or Facebook, whichever you choose, confirms who you are when you sign in. Each handles that step under its own privacy policy."

DELETE_SECTION = {
    "id": "delete",
    "title": "Deleting your account and data",
    "paragraphs": [
        "You can delete your account and its data at any time, whether you signed in with Google, Apple or Facebook.",
        "In the app or on the website: open Settings, tap Delete account, and confirm. Your account, profile and synced history are removed from our servers, and you are signed out.",
        "By email: write to support@zomitranslator.com from the address on your account and ask us to delete it. We confirm once it's done, within 30 days.",
        "History saved only on your device is removed when you clear history in Settings or uninstall the app. You can also remove Zomi Translator's access from your Google, Apple or Facebook account settings.",
    ],
}

for path in FILES:
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    sections = data["privacy"]["sections"]
    for s in sections:
        s["paragraphs"] = [
            ACCOUNT_NEW if p.startswith(ACCOUNT_OLD) or p.startswith("Account information (optional). You can sign in") else p
            for p in s.get("paragraphs", [])
        ] or s.get("paragraphs")
        if s.get("paragraphs") is None:
            s.pop("paragraphs", None)
        if "bullets" in s:
            s["bullets"] = [PROVIDER_NEW if b == PROVIDER_OLD else b for b in s["bullets"]]
    if not any(s.get("id") == "delete" for s in sections):
        idx = next(i for i, s in enumerate(sections) if "Your rights and choices" in s["title"]) + 1
        sections.insert(idx, dict(DELETE_SECTION))
    # Renumber "N. Title" headings so the list stays in order.
    n = 1
    for s in sections:
        title = s["title"]
        if s.get("id") == "delete" or (title[:1].isdigit() and ". " in title):
            base = title.split(". ", 1)[1] if title[:1].isdigit() else title
            s["title"] = f"{n}. {base}"
            n += 1
    summary = data["privacy"]["summary"]
    line = "Sign-in with Google, Apple or Facebook is optional, and you can delete your account anytime in Settings."
    if line not in summary:
        summary.insert(1, line)
    data["lastUpdated"] = "December 5, 2026"
    data["version"] = max(int(data.get("version", 0)), 5)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("updated", path)
