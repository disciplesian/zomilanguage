import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class IdentityReferenceTest(unittest.TestCase):
    def test_reference(self):
        data = json.loads((ROOT / "examples/zomi-identity-en-001.json").read_text(encoding="utf-8"))
        self.assertEqual(data["source"], "I love my language and my people.")
        self.assertEqual(data["reference"], "Ka pau leh ka mite ka it hi.")
        self.assertEqual(data["language"], "Zomi")
        self.assertEqual(data["language_code"], "CTD")
        self.assertFalse(data["training_enabled"])
        self.assertEqual(data["approval"]["reviewer"], "Sianpu")
        self.assertEqual(data["approval"]["score"], 20)
        self.assertEqual(data["review_status"], "approved")

if __name__ == "__main__":
    unittest.main()
