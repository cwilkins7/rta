# Morning Devotional

A small daily devotional web app: one passage of Scripture (ESV) to read, then a short guided reflection.

## Each morning

1. **Be still**: an optional one-minute pause with a breathing guide.
2. **Read**: the day's passage, fetched from the official ESV API.
3. **Reflect**: what stood out, plus a question written for that passage.
4. **Pray**: turn what you read into a short prayer, then mark the day complete.

Entries save automatically on the device. The Journal lists past entries and can export them as Markdown. A streak counter tracks consecutive completed days.

## ESV text

The ESV is copyrighted by Crossway, so no Scripture text is stored in this code.
Each user adds a free ESV API key in Settings:

1. Create an account at https://api.esv.org and register an application (non-commercial).
2. Paste the key into **Settings → ESV API key**.

Without a key the app still works. It shows the reference and a link to read the passage on esv.org.
To respect the API's terms, the app keeps at most the last 5 passages on the device.

## Reading plan

`plan.js` holds a 60-day rotation of passages, each with a theme and a reflection question.
The day of the year picks the entry. Edit or extend that file to change the plan.

## Running it

It is a static site with no build step:

```sh
cd devotional
python3 -m http.server 8000
# open http://localhost:8000
```

Host it on any static host (GitHub Pages, Netlify, etc.) over HTTPS. On a phone, use
"Add to Home Screen" to install it as an app. It opens offline, though new passages need a connection.
