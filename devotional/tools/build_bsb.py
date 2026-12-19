#!/usr/bin/env python3
"""Convert Berean Standard Bible USFM files into the per-book JSON the app reads.

Usage: python3 tools/build_bsb.py <folder of BSB .usfm files> <output folder>

Source used: https://github.com/usfm-bible/examples.bsb (the BSB, public domain).

Each output file bible/<CODE>.json looks like:
  {"code": "PSA", "name": "Psalms", "chapters": [[token, ...], ...]}
Tokens, in reading order:
  ["s", "Heading"]     section heading
  ["d", "A Psalm..."]  psalm superscription
  ["p", "q1"]          start of a paragraph or poetry line (style: p, m, q1, q2, qr, li1, li2, pc, pi1, b)
  ["v", 16]            verse number
  "text"               scripture text
Footnotes and cross-reference lines are left out.
"""
import json
import re
import sys
from pathlib import Path

PARA = {"p", "m", "pmo", "pi1", "pc", "li1", "li2", "q1", "q2", "qr", "b"}
HEADING = {"s1", "s2", "qa"}
SKIP = {"id", "h", "toc1", "toc2", "toc3", "mt1", "ms", "mr", "r"}

# Names people type for each book, besides the book's own names.
ALIASES = {
    "PSA": ["Psalm", "Ps"], "SNG": ["Song of Solomon", "Song of Songs", "Canticles"],
    "JHN": ["John"], "PHP": ["Philippians", "Phil"], "PHM": ["Philemon"],
    "JAS": ["James"], "REV": ["Revelation", "Revelations"], "ECC": ["Ecclesiastes"],
}


def clean_inline(text):
    text = re.sub(r"\\f .*?\\f\*", "", text)          # footnotes
    text = re.sub(r"\\x .*?\\x\*", "", text)          # cross references
    text = re.sub(r"\\\+?[a-z]+[0-9]*\*? ?", "", text)  # character markers such as \nd ... \nd*
    return re.sub(r"\s+", " ", text)


def convert(path):
    chapters, tokens = [], None
    code = name = None
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line:
            continue
        m = re.match(r"\\([a-z]+[0-9]*)\s?(.*)", line)
        if not m:  # continuation text
            if tokens is not None:
                tokens.append(clean_inline(line))
            continue
        tag, rest = m.group(1), m.group(2)
        if tag == "id":
            code = rest.split()[0]
        elif tag == "toc1":
            name = rest.strip()
        elif tag == "c":
            tokens = []
            chapters.append(tokens)
        elif tag in SKIP or tokens is None:
            continue
        elif tag in HEADING:
            tokens.append(["s", clean_inline(rest).strip()])
        elif tag == "d":
            tokens.append(["d", clean_inline(rest).strip()])
        elif tag in PARA:
            tokens.append(["p", "q1" if tag == "pmo" else tag])
            rest = rest.strip()
            if rest.startswith("\\v "):
                tag, rest = "v", rest[3:]
            elif rest:
                tokens.append(clean_inline(rest))
                continue
            else:
                continue
        if tag == "v":
            vm = re.match(r"(\d+)\S*\s?(.*)", rest)
            tokens.append(["v", int(vm.group(1))])
            text = clean_inline(vm.group(2))
            if text.strip():
                tokens.append(text)
        elif tag not in {"id", "toc1", "c", "s1", "s2", "qa", "d"} and tag not in PARA and tag not in SKIP:
            print(f"warning: {path.name}: unhandled marker \\{tag}", file=sys.stderr)

    # Tidy text: merge neighbours, trim the edges of each run.
    for ch in chapters:
        merged = []
        for t in ch:
            if isinstance(t, str) and merged and isinstance(merged[-1], str):
                merged[-1] += " " + t
            else:
                merged.append(t)
        ch[:] = [re.sub(r"\s+", " ", t).strip() if isinstance(t, str) else t for t in merged]
        ch[:] = [t for t in ch if t != ""]
    return code, name, chapters


def main(src, out):
    src, out = Path(src), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    index = {"books": [], "aliases": {}}
    for f in sorted(src.glob("*.usfm")):
        code, name, chapters = convert(f)
        # Some source files lack an \id line; the book code is also in the filename (21ECCBSB.usfm).
        code = code or re.match(r"\d*([1-3A-Z]{3})BSB", f.stem).group(1)
        (out / f"{code}.json").write_text(
            json.dumps({"code": code, "name": name, "chapters": chapters}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        index["books"].append({"code": code, "name": name, "chapters": len(chapters)})
        for alias in [name, *ALIASES.get(code, [])]:
            index["aliases"][alias.lower()] = code
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(index['books'])} books, {sum(b['chapters'] for b in index['books'])} chapters -> {out}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
