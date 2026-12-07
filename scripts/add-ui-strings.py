#!/usr/bin/env python3
"""Adds new English UI labels with an empty Zomi value, marks them "needs draft"
for the reviewer, and copies the shared strings file to every app.

Usage: python3 scripts/add-ui-strings.py "Label one" "Label two"
Never put a Zomi guess here: reviewers fill the Zomi in the admin console.
"""
import json
import shutil
import sys

STRINGS = "content/ui-strings.json"
PENDING = "expo/constants/uiStringsPending.json"
COPIES = [
    "ios/ZomiTranslator/ui-strings.json",
    "android/app/src/main/assets/ui-strings.json",
    "web/src/content/ui-strings.json",
]


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save(path, data):
    with open(path, "w", encoding="utf-8") as f:
        f.write(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def main(labels):
    strings = load(STRINGS)
    pending = load(PENDING)
    added = []
    for label in labels:
        if label in strings:
            continue
        strings[label] = ""
        pending["keys"][label] = {"zomi": "", "status": "needs draft"}
        added.append(label)
    save(STRINGS, strings)
    save(PENDING, pending)
    for copy in COPIES:
        shutil.copyfile(STRINGS, copy)
    print(f"added {len(added)}: {added}")


if __name__ == "__main__":
    main(sys.argv[1:])
