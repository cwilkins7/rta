# Morning Devotional

A small daily devotional web app: one passage of Scripture (Berean Standard Bible) to read, then a short guided reflection.

## Each morning

1. **Be still**: an optional one-minute pause with a breathing guide.
2. **Read**: the day's passage from the Berean Standard Bible, with a button to read the whole chapter.
3. **Reflect**: what stood out, plus a question written for that passage. Optional study notes explain the passage.
4. **Pray**: turn what you read into a short prayer, then mark the day complete.

Entries save automatically on the device. The Journal lists past entries and can export them as Markdown. A streak counter tracks consecutive completed days.

## Scripture text

The app uses the **Berean Standard Bible (BSB)**, which has been dedicated to the public domain.
The full text is bundled in `bible/`, one JSON file per book (about 4.8 MB in all). The app loads
only the book it needs for the day, so there is no API key, no account, and no usage limit.

The files were generated from the BSB USFM files at https://github.com/usfm-bible/examples.bsb
(a copy of the BSB text as of August 2024, with cleaned-up markup and the same wording):

```sh
git clone --depth 1 https://github.com/usfm-bible/examples.bsb /path/to/bsb
python3 tools/build_bsb.py /path/to/bsb bible
```

Headings, psalm titles and poetry line breaks are kept. Footnotes and cross references are left out.

## Study notes

A collapsible **Study notes** section under the passage shows the notes for that day's
verses, plus any overview note for the section they belong to.

The notes are **Aquifer Open Study Notes** © 2026 Mission Mutual, an adaptation of
*Tyndale Open Study Notes* © 2023 Tyndale House Publishers, both under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Aquifer rewrote Tyndale's notes
in simpler English so they translate well; the content and verse coverage follow Tyndale's.
The license requires the credit line shown under the notes, and any changes to the notes'
text must be shared under the same license.

They are bundled in `notes/`, one JSON file per book (about 5 MB), generated with:

```sh
git clone --depth 1 https://github.com/BibleAquifer/AquiferOpenStudyNotes /path/to/aosn
python3 tools/build_notes.py /path/to/aosn/eng/json notes bible/index.json
```

To use different notes later (for example Tyndale's original text, or your own), write a
converter that produces the same format, described at the top of `tools/build_notes.py`, and
update the credit line in `index.html`.

## Reading plan

`plan.js` holds a 60-day rotation of passages, each with a theme and a reflection question.
The day of the year picks the entry. Edit or extend that file to change the plan. References can be
a chapter (`Psalm 23`), a verse range (`Matthew 5:1-12`), or a range across chapters (`Genesis 1:1-2:3`).

## Following the sermon series

`series.js` holds one entry per Sunday: date, series name, sermon title and main passage.
From that Sunday through Saturday, the daily reading follows the sermon instead of the
60-day plan:

- **Sunday** reads the passage before hearing it preached.
- **Monday–Saturday** reread it, each day through a different question (what stayed with
  you, what it shows about God, what it shows about us, what to trust or obey, who to share
  it with, and a look back over the week).
- Any day can be given its own reading or question with `days` (see the example in the file).

Weeks with no entry use the 60-day plan. The series name replaces "Day N" at the top of the page.

## Sermon links (YouTube and Spotify)

A "Sunday's message" card shows the most recent sermon as of the day being viewed, with
**Watch on YouTube** and **Listen on Spotify** buttons. Channel links also appear in the footer.

The data comes from public feeds, so no API keys are needed:

- **YouTube**: every channel has a public feed of its newest videos (about the last 15).
- **Podcast**: the show's RSS feed, the same one Spotify reads. Spotify doesn't put episode
  links in that feed, so the Listen button opens the show on Spotify.

`tools/sync_sermons.py` reads both feeds and writes `sermons.json`. The **Sync sermons**
GitHub workflow (`.github/workflows/sync-sermons.yml`) runs it every morning and on Sunday
afternoon, and commits any change. GitHub runs scheduled workflows only on the repository's
default branch, so it starts once this is merged there; it can also be started by hand from the
Actions tab.

### Setup

Fill in `sermons.config.json`:

| Setting | What to put there |
|---|---|
| `youtube.channelUrl` | The channel link, for example `https://www.youtube.com/@yourchurch` |
| `youtube.channelId` can stay empty | It is looked up from `channelUrl` on each run. |
| `youtube.titleFilter` | Optional. Only videos whose titles match are kept, e.g. `sermon\|message`. Shorts and videos with zero views (scheduled or unused livestreams) are always skipped. |
| `youtube.genericTitle` | Optional. When most videos share one title (for example the channel name), the card shows this instead. Default: `Sunday Service`. |
| `podcast.feedUrl` | Optional. The podcast's RSS feed (in Spotify for Creators: Settings → Availability → RSS distribution). Adds episode titles and dates, and a card for weeks with no video. The Spotify button works without it. |
| `podcast.spotifyUrl` | The show link, for example `https://open.spotify.com/show/...` |

Run it once by hand to check: `python3 tools/sync_sermons.py`. If one feed is down, the
previous data for it is kept and the job reports a failure.

## Running it

It is a static site with no build step:

```sh
cd devotional
python3 -m http.server 8000
# open http://localhost:8000
```

Host it on any static host (GitHub Pages, Netlify, etc.) over HTTPS. On a phone, use
"Add to Home Screen" to install it as an app. It works offline for any book it has already opened.
