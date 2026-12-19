#!/usr/bin/env python3
"""Fetch the church's latest sermons from YouTube and the podcast feed into sermons.json.

Usage: python3 tools/sync_sermons.py [--config sermons.config.json] [--out sermons.json]

Settings live in sermons.config.json:
  youtube.channelId    the channel's ID (starts with "UC"); its public feed needs no API key.
                       Optional: if empty, it is looked up from channelUrl (an @handle link).
  youtube.channelUrl   link to the channel, shown in the app
  youtube.titleFilter  optional regular expression; only matching video titles are kept
  youtube.genericTitle label used when the same title repeats on most videos (default "Sunday Service")
  podcast.feedUrl      the podcast's RSS feed (the same feed Spotify reads)
  podcast.spotifyUrl   link to the show on Spotify, shown in the app
  podcast.titleFilter  optional regular expression for episode titles
  keep                 how many recent items to keep from each source

A source with no ID or feed is skipped. If a fetch fails, the previous data for that source is kept.
"""
import argparse
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
    "itunes": "http://www.itunes.com/dtds/podcast-1.0.dtd",
}
UA = "devotional-sermon-sync/1.0"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as res:
        return res.read()


def keep_title(title, pattern):
    return not pattern or re.search(pattern, title, re.IGNORECASE)


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def channel_id_from_page(url):
    """Find a channel's UC… ID from its page, e.g. https://www.youtube.com/@name."""
    html = fetch(url).decode("utf-8", "replace")
    for pattern in (
        r'<link rel="canonical" href="https://www\.youtube\.com/channel/(UC[\w-]{22})"',
        r'"externalId":"(UC[\w-]{22})"',
        r'"channelId":"(UC[\w-]{22})"',
    ):
        m = re.search(pattern, html)
        if m:
            return m.group(1)
    raise ValueError(f"couldn't find a channel ID on {url}")


def youtube(cfg, keep):
    channel = cfg.get("channelId", "").strip()
    if not channel and cfg.get("channelUrl", "").strip():
        channel = channel_id_from_page(cfg["channelUrl"].strip())
        print(f"youtube: channel ID {channel} (from {cfg['channelUrl'].strip()})")
    if not channel:
        return None
    url = channel if "://" in channel else f"https://www.youtube.com/feeds/videos.xml?channel_id={channel}"
    root = ET.fromstring(fetch(url))
    items = []
    for e in root.findall("atom:entry", NS):
        title = (e.findtext("atom:title", "", NS) or "").strip()
        link = e.find("atom:link[@rel='alternate']", NS)
        href = link.get("href") if link is not None else ""
        if "/shorts/" in href or not keep_title(title, cfg.get("titleFilter")):
            continue
        # Zero views usually means a scheduled or unused livestream, not the finished service.
        stats = e.find("media:group/media:community/media:statistics", NS)
        if stats is not None and stats.get("views") == "0":
            continue
        vid = e.findtext("yt:videoId", "", NS)
        thumb = e.find("media:group/media:thumbnail", NS)
        items.append({
            "title": title,
            "url": f"https://www.youtube.com/watch?v={vid}" if vid else href,
            "published": e.findtext("atom:published", "", NS),
            "thumbnail": thumb.get("url") if thumb is not None else "",
        })
    # If most videos share one title (e.g. the channel name), it says nothing about the
    # sermon, so show a plain label instead. Real sermon titles come through unchanged.
    titles = [i["title"] for i in items]
    for t in set(titles):
        if titles.count(t) >= 3 and titles.count(t) * 2 >= len(titles):
            for i in items:
                if i["title"] == t:
                    i["title"] = cfg.get("genericTitle") or "Sunday Service"
    return items[:keep]


def podcast(cfg, keep):
    feed = cfg.get("feedUrl", "").strip()
    if not feed:
        return None
    root = ET.fromstring(fetch(feed))
    items = []
    for it in root.findall("./channel/item"):
        title = (it.findtext("title") or "").strip()
        if not keep_title(title, cfg.get("titleFilter")):
            continue
        try:
            published = iso(parsedate_to_datetime(it.findtext("pubDate")))
        except (TypeError, ValueError):
            published = ""
        enc = it.find("enclosure")
        items.append({
            "title": title,
            "url": (it.findtext("link") or "").strip(),
            "audio": enc.get("url") if enc is not None else "",
            "published": published,
            "duration": it.findtext("itunes:duration", "", NS),
        })
    items.sort(key=lambda x: x["published"], reverse=True)
    return items[:keep]


def main():
    ap = argparse.ArgumentParser()
    here = Path(__file__).resolve().parent.parent
    ap.add_argument("--config", default=here / "sermons.config.json")
    ap.add_argument("--out", default=here / "sermons.json")
    args = ap.parse_args()

    cfg = json.loads(Path(args.config).read_text())
    out = Path(args.out)
    old = json.loads(out.read_text()) if out.exists() else {}
    keep = int(cfg.get("keep", 15))

    data = {
        "links": {
            "youtube": cfg.get("youtube", {}).get("channelUrl", ""),
            "spotify": cfg.get("podcast", {}).get("spotifyUrl", ""),
        },
        "youtube": old.get("youtube", []),
        "podcast": old.get("podcast", []),
    }
    failed = False
    for name, fn, section in (("youtube", youtube, "youtube"), ("podcast", podcast, "podcast")):
        try:
            items = fn(cfg.get(section, {}), keep)
            if items is None:
                print(f"{name}: not configured, skipped")
                data[name] = []
            else:
                data[name] = items
                print(f"{name}: {len(items)} items")
        except Exception as e:  # keep the old data if a feed is down
            failed = True
            print(f"{name}: fetch failed, keeping previous data ({e})", file=sys.stderr)

    # Only touch the file (and its timestamp) when something changed.
    if {k: v for k, v in old.items() if k != "updated"} != data:
        data["updated"] = iso(datetime.now(timezone.utc))
        out.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
        print(f"wrote {out}")
    else:
        print("no changes")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
