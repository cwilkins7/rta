#!/usr/bin/env python3
"""Convert study notes into the per-book JSON the app reads.

Usage: python3 tools/build_notes.py <Aquifer notes folder> <output folder>

Source used: https://github.com/BibleAquifer/AquiferOpenStudyNotes (the eng/json folder).
Aquifer Open Study Notes © 2026 Mission Mutual, an adaptation of Tyndale Open Study Notes
© 2023 Tyndale House Publishers, both under CC BY-SA 4.0.

To use a different set of notes later, write a converter that produces the same output.
Each output file notes/<CODE>.json looks like:
  {"code": "DAN", "notes": [[start, end, "3:16–18", blocks], ...]}
where start and end are chapter*1000+verse, and blocks is a list of
  ["p", segments]   a paragraph
  ["li", segments]  a bulleted paragraph
  ["h", segments]   a small heading
and segments are plain strings, or ["i", text] for italics, or ["b", text] for bold.
The notes' HTML is reduced to this structure here, so the app never inserts HTML.
"""
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path


class NoteParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks = []
        self.cur = None       # current block
        self.style = []       # open em/strong tags
        self.li_depth = 0
        self.li_fresh = False  # next paragraph is the first in its <li>

    def start_block(self, kind):
        self.end_block()
        self.cur = [kind, []]

    def end_block(self):
        if self.cur:
            segs = self.cur[1]
            # trim whitespace at the edges of the block
            while segs and isinstance(segs[0], str) and not segs[0].strip():
                segs.pop(0)
            if segs and isinstance(segs[0], str):
                segs[0] = segs[0].lstrip()
            if segs and isinstance(segs[-1], str):
                segs[-1] = segs[-1].rstrip()
            if any((s if isinstance(s, str) else s[1]).strip() for s in segs):
                self.blocks.append(self.cur)
        self.cur = None

    def handle_starttag(self, tag, attrs):
        if tag == "li":
            self.li_depth += 1
            self.li_fresh = True
            self.start_block("li")
        elif tag == "p":
            if self.li_depth and self.li_fresh and self.cur and not self.cur[1]:
                self.li_fresh = False  # first paragraph of the list item keeps the bullet
            else:
                self.start_block("p")
        elif tag == "h3":
            self.start_block("h")
        elif tag in ("em", "i"):
            self.style.append("i")
        elif tag in ("strong", "b"):
            self.style.append("b")
        elif tag == "br":
            self.add_text(" ")

    def handle_endtag(self, tag):
        if tag in ("p", "h3"):
            self.end_block()
        elif tag == "li":
            self.end_block()
            self.li_depth = max(0, self.li_depth - 1)
        elif tag in ("em", "i", "strong", "b") and self.style:
            self.style.pop()

    def add_text(self, text):
        text = text.replace("\u00a0", " ")
        if not text:
            return
        if self.cur is None:
            self.start_block("p")
        segs = self.cur[1]
        style = self.style[-1] if self.style else None
        if style:
            if segs and isinstance(segs[-1], list) and segs[-1][0] == style:
                segs[-1][1] += text
            else:
                segs.append([style, text])
        elif segs and isinstance(segs[-1], str):
            segs[-1] += text
        else:
            segs.append(text)

    def handle_data(self, data):
        self.add_text(re.sub(r"\s+", " ", data))


def to_blocks(html):
    p = NoteParser()
    p.feed(html)
    p.close()
    p.end_block()
    return p.blocks


def cv(ref):  # "27003016" -> (27, 3016)
    return int(ref[:2]), int(ref[2:5]) * 1000 + int(ref[5:8])


def label(title):  # "Daniel 3:16–18" -> "3:16–18", "Psalms 7:title" -> "7 title"
    m = re.match(r"^(?:[1-3] )?[A-Za-z][A-Za-z ]*? (\d.*)$", title.strip())
    return (m.group(1) if m else title).replace(":title", " title").replace(".", ":")


def main(src, out, bible_index):
    src, out = Path(src), Path(out)
    books = json.loads(Path(bible_index).read_text())["books"]  # canonical order
    out.mkdir(parents=True, exist_ok=True)
    total = 0
    for f in sorted(src.glob("*.content.json")):
        num = int(f.name.split(".")[0])
        code = books[num - 1]["code"]
        notes = []
        for item in json.loads(f.read_text(encoding="utf-8")):
            ref = item["index_reference"]
            start_ref, _, end_ref = ref.partition("-")
            b1, start = cv(start_ref)
            _, end = cv(end_ref or start_ref)
            blocks = to_blocks(item["content"])
            if blocks:
                notes.append([start, end, label(item["title"]), blocks])
        # By start verse; at the same start, wider overviews first.
        notes.sort(key=lambda n: (n[0], -n[1]))
        (out / f"{code}.json").write_text(
            json.dumps({"code": code, "notes": notes}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        total += len(notes)
    print(f"{total} notes -> {out}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("Usage: build_notes.py <notes json folder> <output folder> <bible/index.json>")
    main(*sys.argv[1:])
