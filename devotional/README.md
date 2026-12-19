# Morning Devotional

A small daily devotional web app: one passage of Scripture (Berean Standard Bible) to read, then a short guided reflection.

## Each morning

1. **Be still**: an optional one-minute pause with a breathing guide.
2. **Read**: the day's passage from the Berean Standard Bible, with a button to read the whole chapter.
3. **Reflect**: what stood out, plus a question written for that passage.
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

## Reading plan

`plan.js` holds a 60-day rotation of passages, each with a theme and a reflection question.
The day of the year picks the entry. Edit or extend that file to change the plan. References can be
a chapter (`Psalm 23`), a verse range (`Matthew 5:1-12`), or a range across chapters (`Genesis 1:1-2:3`).

## Running it

It is a static site with no build step:

```sh
cd devotional
python3 -m http.server 8000
# open http://localhost:8000
```

Host it on any static host (GitHub Pages, Netlify, etc.) over HTTPS. On a phone, use
"Add to Home Screen" to install it as an app. It works offline for any book it has already opened.
