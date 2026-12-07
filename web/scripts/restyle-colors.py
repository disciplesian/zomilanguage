"""
One-off codemod (Dec 2026): moves the website from the old neon-on-navy colours to the
theme tokens in src/theme.css (z-bg, z-card, z-ink, z-primary, z-gold, z-green, ...).

Run from web/: python3 scripts/restyle-colors.py
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent / "src"
SKIP = {"ui"}  # shadcn components already use the theme variables

GROUPS = {
    "primary": "00f0ff 00d9ff 7df6ff 80f7ff 00e5ff 8af7ff 9af7ff 5cf6ff",
    "gold": "ffd000 ffe066 fff200 ffea00 ffb84d",
    "green": "00ff88 7dffbe 00e08a 5dffb0 7ee8a2 00e676 8affc4 3ff0a8",
    "danger": "ff5e5e ff8a8a ffb3b3 ff5c5c ff7b7b",
    "hibiscus": "ff4d9e ff9ecb ff4081",
    "tertiary": "8c5cff 7c4dff b79bff c0a6ff b98cff 63c0ff 1d9bf0 9ad8ff 7cc8ff",
}
HEX = {h: g for g, hs in GROUPS.items() for h in hs.split()}
DARK = "10131f 0b1020 131722 0e1120 0b1226 05070d 2a2f45 252a41 20243a 1c2035 1b2036 1b1f30 363d5a 323854".split()
PAGE_DARK = {"2a2f45", "05070d", "363d5a", "323854"}

RGBA = {
    "0,240,255": "primary", "0, 240, 255": "primary",
    "255,208,0": "gold", "255, 208, 0": "gold",
    "0,255,136": "green", "0, 255, 136": "green",
    "255,94,94": "danger", "255, 94, 94": "danger",
    "140,92,255": "tertiary", "140, 92, 255": "tertiary",
}

TEXT_ALPHA = {"30": "55", "35": "55", "40": "55", "45": "60", "50": "60", "55": "65"}
BG_ALPHA = {"5": "[0.03]", "8": "[0.04]", "10": "[0.05]", "12": "[0.06]", "15": "[0.07]", "20": "[0.09]"}


def swap_hex(m: re.Match) -> str:
    prefix, hexv, rest = m.group(1), m.group(2).lower(), m.group(3) or ""
    util = prefix.split(":")[-1].rstrip("-")
    if hexv in HEX:
        return f"{prefix}z-{HEX[hexv]}{rest}"
    if hexv in DARK:
        if util in ("text", "fill", "stroke"):
            return f"{prefix}z-on-primary{rest}"
        if util == "border":
            return f"{prefix}z-border{rest}"
        if util in ("bg", "from", "to", "via"):
            return f"{prefix}{'z-bg' if hexv in PAGE_DARK else 'z-card'}{rest}"
    return m.group(0)


def swap_white(m: re.Match) -> str:
    prefix, alpha = m.group(1), m.group(2)
    util = prefix.split(":")[-1].rstrip("-")
    if util in ("text", "placeholder", "fill", "stroke", "decoration"):
        return f"{prefix}z-ink" + (f"/{TEXT_ALPHA.get(alpha, alpha)}" if alpha else "")
    if util in ("border", "divide", "ring", "outline"):
        if alpha and int(alpha) >= 30:
            return f"{prefix}z-ink/20"
        return f"{prefix}z-border"
    if util in ("bg", "from", "to", "via"):
        if not alpha:
            return m.group(0)  # a real white surface (e.g. the Google button)
        return f"{prefix}z-ink/{BG_ALPHA.get(alpha, '[0.05]')}"
    return m.group(0)


def fix_fills(cls: str) -> str:
    """Text on a solid coloured fill gets that fill's readable ink."""
    if re.search(r"(?<![\w-])bg-z-gold(?![/\w-])", cls):
        cls = re.sub(r"text-z-(on-primary|ink)(?![/\w-])", "text-z-on-gold", cls)
    elif re.search(r"(?<![\w-])bg-z-(green|danger|hibiscus|tertiary)(?![/\w-])", cls):
        cls = re.sub(r"text-z-(on-primary|ink)(?![/\w-])", "text-z-on-color", cls)
    elif re.search(r"(?<![\w-])bg-z-primary(?![/\w-])", cls):
        cls = re.sub(r"text-z-ink(?![/\w-])", "text-z-on-primary", cls)
    return cls


def transform(src: str) -> str:
    # Neon glow shadows go away entirely.
    src = re.sub(r"\s?(?:[\w:]+:)?(?:drop-)?shadow-\[0_0_[^\]\s]*rgba\([^\]\s]*\)\]", "", src)
    src = re.sub(r"\s?(?:[\w:]+:)?(?:drop-)?shadow-\[0_0_[^\]\s]*#[0-9a-fA-F]{3,8}[^\]\s]*\]", "", src)
    src = re.sub(r"\s?(?:[\w:]+:)?shadow-\[0_[^\]\s]*rgba\((?:0,240,255|0,255,136|255,208,0|140,92,255)[^\]\s]*\)\]", "", src)
    src = re.sub(r"((?:[\w-]+:)*(?:text|bg|border|ring|from|to|via|fill|stroke|outline|divide|placeholder|decoration|accent|caret|shadow)-)\[#([0-9a-fA-F]{6})\](/(?:\d+|\[[\d.]+\]))?", swap_hex, src)
    src = re.sub(r"((?:[\w-]+:)*(?:text|bg|border|ring|from|to|via|fill|stroke|outline|divide|placeholder|decoration)-)white(?:/(\d+))?(?![\w-])", swap_white, src)
    # Quoted hex in inline styles and helper maps.
    def quoted(m: re.Match) -> str:
        hexv = m.group(2).lower()
        if hexv in HEX:
            return f"{m.group(1)}rgb(var(--z-{HEX[hexv]})){m.group(1)}"
        return m.group(0)
    src = re.sub(r"(['\"])#([0-9a-fA-F]{6})\1", quoted, src)
    for k, g in RGBA.items():
        src = re.sub(r"rgba\(" + re.escape(k) + r",\s*([\d.]+)\)", rf"rgb(var(--z-{g}) / \1)", src)
    # Per class-string fixes for text on solid fills.
    src = re.sub(r"(['\"`])([^'\"`\n]*\bbg-z-[^'\"`\n]*)\1", lambda m: m.group(1) + fix_fills(m.group(2)) + m.group(1), src)
    return src


changed = 0
for path in ROOT.rglob("*.tsx"):
    if SKIP & set(path.relative_to(ROOT).parts):
        continue
    before = path.read_text()
    after = transform(before)
    if after != before:
        path.write_text(after)
        changed += 1
print(f"Updated {changed} files")
