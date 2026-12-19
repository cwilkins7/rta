(() => {
  "use strict";

  const PLAN = window.PLAN;
  const KEYS = {
    entries: "devo.entries",
    settings: "devo.settings",
  };

  const $ = (id) => document.getElementById(id);
  const load = (k, fallback) => {
    try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; }
  };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  let settings = Object.assign({ showVerses: true, showHeadings: true }, load(KEYS.settings, {}));
  let fullChapter = false;
  let entries = load(KEYS.entries, {});
  let current = startOfDay(new Date());

  // ---------- dates ----------
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function isoDate(d) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function dayOfYear(d) {
    return Math.round((startOfDay(d) - new Date(d.getFullYear(), 0, 1)) / 86400000) + 1;
  }
  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return startOfDay(x); }
  function sameDay(a, b) { return isoDate(a) === isoDate(b); }
  // Reflection questions for rereading the sermon passage through the week.
  const WEEK_QUESTIONS = {
    sun: "Read the passage you'll hear preached today. What questions do you bring to it?",
    mon: "Read it again slowly. What word or phrase from Sunday's message stayed with you?",
    tue: "What does this passage show you about who God is?",
    wed: "What does it reveal about you, and about our need for God?",
    thu: "Is there a promise to trust, a command to obey, or an example to follow here?",
    fri: "Who in your life needs what this passage offers? How could you share it?",
    sat: "Look back over the week. How has this passage shaped you? Pray it back to God.",
  };
  const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

  // The sermon whose week (that Sunday through Saturday) contains the given day.
  function sermonFor(d) {
    const day = isoDate(d);
    let best = null;
    for (const s of window.SERMONS || []) {
      if (!s.date || !s.passage || s.date > day) continue;
      const [y, m, dd] = s.date.split("-").map(Number);
      const diff = Math.round((startOfDay(d) - new Date(y, m - 1, dd)) / 86400000);
      if (diff <= 6 && (!best || s.date > best.date)) best = s;
    }
    return best;
  }

  function readingFor(d) {
    const sermon = sermonFor(d);
    if (!sermon) return PLAN[(dayOfYear(d) - 1) % PLAN.length];
    const wd = WEEKDAYS[d.getDay()];
    return {
      ref: sermon.passage,
      title: sermon.title || "Sunday's Sermon",
      question: WEEK_QUESTIONS[wd],
      ...(sermon.days?.[wd] || {}),
      series: sermon.series || "Sunday's sermon",
    };
  }

  // ---------- render ----------
  function render() {
    fullChapter = false;
    const today = startOfDay(new Date());
    const reading = readingFor(current);
    const key = isoDate(current);
    const entry = entries[key] || {};

    $("dateLabel").textContent = current.toLocaleDateString(undefined, {
      weekday: "long", month: "long", day: "numeric",
    });
    $("todayBtn").hidden = sameDay(current, today);
    $("nextDay").disabled = current >= today;
    $("nextDay").style.visibility = current >= today ? "hidden" : "visible";

    $("eyebrowLead").textContent = reading.series || `Day ${dayOfYear(current)}`;
    $("streak").textContent = streakText();
    $("title").textContent = reading.title;
    $("ref").textContent = reading.ref;
    $("question").textContent = reading.question;

    $("observe").value = entry.observe || "";
    $("reflect").value = entry.reflect || "";
    $("pray").value = entry.pray || "";
    setDone(!!entry.done);
    $("saved").textContent = entry.updated ? "Saved on this device." : "";

    loadPassage(reading.ref);
    sermonsReady.then(renderSermon);
  }

  function setDone(done) {
    const b = $("doneBtn");
    b.textContent = done ? "✓ Completed" : "Mark today complete";
    b.classList.toggle("done", done);
  }

  function streakText() {
    let d = startOfDay(new Date());
    if (!entries[isoDate(d)]?.done) d = addDays(d, -1);
    let n = 0;
    while (entries[isoDate(d)]?.done) { n++; d = addDays(d, -1); }
    return n === 1 ? "1-day streak" : `${n}-day streak`;
  }

  // ---------- passage ----------
  // Scripture comes from the bundled Berean Standard Bible files in bible/.
  let bibleIndex = null;
  const bookCache = {};

  async function getIndex() {
    if (!bibleIndex) bibleIndex = await (await fetch("bible/index.json")).json();
    return bibleIndex;
  }
  async function getBook(code) {
    if (!bookCache[code]) {
      const res = await fetch(`bible/${code}.json`);
      if (!res.ok) throw new Error(`Missing book file ${code}.json`);
      bookCache[code] = await res.json();
    }
    return bookCache[code];
  }

  // "Genesis 1:1-2:3", "Psalm 23", "Matthew 5:1-12", "Psalm 23-24"
  function parseRef(ref, index) {
    const m = ref.trim().match(/^(.+?)\s+(\d+)(?::(\d+))?(?:\s*[-–]\s*(?:(\d+):)?(\d+))?$/);
    if (!m) throw new Error(`Couldn't read the reference "${ref}".`);
    const code = index.aliases[m[1].toLowerCase()];
    if (!code) throw new Error(`Unknown book "${m[1]}".`);
    const c1 = +m[2];
    const v1 = m[3] ? +m[3] : 1;
    let c2 = c1, v2 = Infinity;
    if (m[5]) {
      if (m[4]) { c2 = +m[4]; v2 = +m[5]; }
      else if (m[3]) { v2 = +m[5]; }   // Matthew 5:1-12
      else { c2 = +m[5]; }             // Psalm 23-24
    }
    return { code, c1, v1, c2, v2 };
  }

  // Pick the tokens between start and end verse, keeping headings and paragraph
  // breaks that lead into a verse inside the range.
  function selectTokens(book, r) {
    const out = [];
    for (let c = r.c1; c <= r.c2; c++) {
      const tokens = book.chapters[c - 1];
      if (!tokens) break;
      const from = c === r.c1 ? r.v1 : 1;
      const to = c === r.c2 ? r.v2 : Infinity;
      let verse = 0, pending = [];
      for (const t of tokens) {
        if (Array.isArray(t) && t[0] === "v") {
          verse = t[1];
          if (verse >= from && verse <= to) {
            out.push(...pending, { verse, chapter: c, first: c !== r.c1 && verse === 1 });
          }
          pending = [];
          continue;
        }
        const isText = typeof t === "string";
        const inRange = verse >= from && verse <= to;
        if (isText) {
          if (inRange && verse > 0) out.push(t);
          else pending = []; // marks before out-of-range text belong to that text
        } else {
          // A paragraph mark inside a verse that is in range continues the verse.
          if (t[0] === "p" && inRange && verse > 0 && !pending.length) out.push(t);
          else pending.push(t);
        }
      }
    }
    while (out.length && Array.isArray(out[out.length - 1])) out.pop(); // no empty trailing paragraph
    return out;
  }

  function renderTokens(tokens) {
    const box = $("passage");
    box.replaceChildren();
    let block = null;
    const newBlock = (cls) => {
      block = document.createElement("p");
      block.className = cls;
      box.append(block);
      return block;
    };
    for (const t of tokens) {
      if (typeof t === "string") {
        (block || newBlock("p")).append(document.createTextNode(t + " "));
      } else if (t.verse !== undefined) {
        if (!block) newBlock("p");
        if (t.first) {
          const s = document.createElement("span");
          s.className = "cn"; s.textContent = t.chapter;
          block.append(s);
        } else if (settings.showVerses) {
          const s = document.createElement("sup");
          s.className = "vn"; s.textContent = t.verse;
          block.append(s);
        }
      } else if (t[0] === "p") {
        if (t[1] === "b") { block = null; box.append(Object.assign(document.createElement("div"), { className: "stanza" })); }
        else newBlock(t[1]);
      } else if (t[0] === "s") {
        if (!settings.showHeadings) continue;
        const h = document.createElement("h3");
        h.className = "heading"; h.textContent = t[1];
        box.append(h); block = null;
      } else if (t[0] === "d") {
        const d = document.createElement("p");
        d.className = "d"; d.textContent = t[1];
        box.append(d); block = null;
      }
    }
  }

  // ---------- study notes ----------
  // notes/<CODE>.json is built by tools/build_notes.py (see that file for the format).
  const notesCache = {};
  async function getNotes(code) {
    if (!(code in notesCache)) {
      const res = await fetch(`notes/${code}.json`);
      notesCache[code] = res.ok ? (await res.json()).notes : [];
    }
    return notesCache[code];
  }

  // Notes that start inside the passage, plus overviews from the same chapter that cover its start.
  function notesForRange(notes, r) {
    const from = r.c1 * 1000 + r.v1;
    const to = r.c2 * 1000 + (r.v2 === Infinity ? 999 : r.v2);
    return notes.filter(([start, end]) =>
      (start >= from && start <= to) ||
      (start < from && end >= from && Math.floor(start / 1000) === r.c1));
  }

  function segmentsTo(el, segs) {
    for (const s of segs) {
      if (typeof s === "string") { el.append(document.createTextNode(s)); continue; }
      const t = document.createElement(s[0] === "b" ? "strong" : "em");
      t.textContent = s[1];
      el.append(t);
    }
  }

  async function renderNotes(code, range, token) {
    const card = $("notesCard");
    let picked = [];
    try { picked = notesForRange(await getNotes(code), range); } catch { /* notes are optional */ }
    if (token !== loadToken) return;
    card.hidden = !picked.length;
    $("notesCount").textContent = picked.length ? `(${picked.length})` : "";
    const list = $("notesList");
    list.replaceChildren();
    for (const [, , label, blocks] of picked) {
      const div = document.createElement("div");
      div.className = "note";
      const ref = document.createElement("p");
      ref.className = "note-ref";
      ref.textContent = label;
      div.append(ref);
      let ul = null;
      for (const [kind, segs] of blocks) {
        if (kind === "li") {
          if (!ul) { ul = document.createElement("ul"); div.append(ul); }
          const li = document.createElement("li");
          segmentsTo(li, segs);
          ul.append(li);
        } else {
          ul = null;
          const p = document.createElement(kind === "h" ? "h4" : "p");
          segmentsTo(p, segs);
          div.append(p);
        }
      }
      list.append(div);
    }
  }

  $("notesDetails").open = settings.notesOpen === true;
  $("notesDetails").addEventListener("toggle", () => {
    settings.notesOpen = $("notesDetails").open;
    save(KEYS.settings, settings);
  });

  function showNotice(text) {
    const div = document.createElement("div");
    div.className = "notice";
    div.textContent = text;
    $("passage").replaceChildren(div);
  }

  let loadToken = 0;
  async function loadPassage(ref) {
    const token = ++loadToken;
    try {
      const index = await getIndex();
      const r = parseRef(ref, index);
      const range = fullChapter ? { ...r, v1: 1, v2: Infinity } : r;
      const book = await getBook(r.code);
      if (token !== loadToken) return;
      const tokens = selectTokens(book, range);
      if (!tokens.length) throw new Error(`No text found for ${ref}.`);
      renderTokens(tokens);
      renderNotes(r.code, range, token);
      const partial = r.v1 !== 1 || r.v2 !== Infinity;
      $("fullBtn").hidden = !partial;
      $("fullBtn").textContent = fullChapter ? "Show today's verses only" : "Read the whole chapter";
    } catch (err) {
      if (token !== loadToken) return;
      $("notesCard").hidden = true;
      showNotice(err instanceof TypeError
        ? "Couldn't load today's passage. Check your connection and try again."
        : err.message);
    }
  }

  $("fullBtn").addEventListener("click", () => {
    fullChapter = !fullChapter;
    loadPassage(readingFor(current).ref);
  });

  // ---------- sermons ----------
  // sermons.json is refreshed by the "Sync sermons" GitHub workflow (tools/sync_sermons.py).
  let sermons = null;
  const sermonsReady = fetch("sermons.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((d) => { sermons = d; });

  // The latest item published on or before the end of the given day.
  function latestAsOf(list, day) {
    const end = addDays(day, 1).getTime();
    return (list || [])
      .filter((s) => s.published && Date.parse(s.published) < end)
      .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))[0];
  }

  function setLink(id, url) {
    const el = $(id);
    el.hidden = !url;
    if (url) el.href = url;
  }

  function renderSermon() {
    const card = $("sermonCard");
    const links = sermons?.links || {};
    setLink("ytChannel", links.youtube);
    setLink("spChannel", links.spotify);

    const video = latestAsOf(sermons?.youtube, current);
    let episode = latestAsOf(sermons?.podcast, current);
    // Pair the episode with the video only when they are from the same week.
    if (video && episode && Math.abs(Date.parse(video.published) - Date.parse(episode.published)) > 6 * 86400000) {
      episode = null;
    }
    const main = video || episode;
    card.hidden = !main;
    if (!main) return;

    $("sermonTitle").textContent = main.title;
    $("sermonDate").textContent = new Date(main.published).toLocaleDateString(undefined, { dateStyle: "long" });
    setLink("sermonThumbLink", video?.thumbnail ? video.url : "");
    if (video?.thumbnail) {
      $("sermonThumb").onerror = () => { $("sermonThumbLink").hidden = true; };
      $("sermonThumb").src = video.thumbnail;
    }
    setLink("watchBtn", video?.url);

    // Spotify's episode pages aren't in the RSS feed, so the button opens the show on Spotify.
    // Without a Spotify link, fall back to the episode's own page or audio file.
    const listen = links.spotify || episode?.url || episode?.audio;
    setLink("listenBtn", links.spotify || episode ? listen : "");
    $("listenBtn").textContent = links.spotify ? "Listen on Spotify" : "Listen";
  }

  // ---------- journal ----------
  let saveTimer;
  function persistEntry(extra = {}) {
    const key = isoDate(current);
    const reading = readingFor(current);
    const prev = entries[key] || {};
    const next = {
      ...prev,
      ref: reading.ref,
      title: reading.title,
      question: reading.question,
      observe: $("observe").value,
      reflect: $("reflect").value,
      pray: $("pray").value,
      updated: new Date().toISOString(),
      ...extra,
    };
    const empty = !next.observe && !next.reflect && !next.pray && !next.done;
    if (empty) delete entries[key]; else entries[key] = next;
    save(KEYS.entries, entries);
    $("saved").textContent = empty ? "" : "Saved on this device.";
    $("streak").textContent = streakText();
  }

  ["observe", "reflect", "pray"].forEach((id) => {
    $(id).addEventListener("input", () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => persistEntry(), 400);
    });
  });

  $("doneBtn").addEventListener("click", () => {
    const done = !entries[isoDate(current)]?.done;
    persistEntry({ done });
    setDone(done);
  });

  function openJournal() {
    const list = $("journalList");
    list.replaceChildren();
    const keys = Object.keys(entries).sort().reverse();
    if (!keys.length) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = "Nothing here yet. Your reflections will appear here.";
      list.append(p);
    }
    for (const k of keys) {
      const e = entries[k];
      const div = document.createElement("div");
      div.className = "entry";
      const h = document.createElement("h3");
      h.textContent = `${e.title} · ${e.ref}`;
      const meta = document.createElement("p");
      meta.className = "meta";
      const [y, m, d] = k.split("-").map(Number);
      meta.textContent = new Date(y, m - 1, d).toLocaleDateString(undefined, { dateStyle: "full" }) + (e.done ? " · ✓" : "");
      div.append(h, meta);
      for (const [label, val] of [["Stood out", e.observe], ["Reflection", e.reflect], ["Prayer", e.pray]]) {
        if (!val) continue;
        const l = document.createElement("div"); l.className = "label"; l.textContent = label;
        const p = document.createElement("p"); p.textContent = val;
        div.append(l, p);
      }
      div.style.cursor = "pointer";
      div.onclick = () => { current = new Date(y, m - 1, d); $("journalDialog").close(); render(); window.scrollTo(0, 0); };
      list.append(div);
    }
    $("journalDialog").showModal();
  }

  function exportJournal() {
    const lines = [];
    for (const k of Object.keys(entries).sort()) {
      const e = entries[k];
      lines.push(`## ${k} — ${e.title} (${e.ref})`, "");
      if (e.question) lines.push(`*${e.question}*`, "");
      if (e.observe) lines.push(`**Stood out:** ${e.observe}`, "");
      if (e.reflect) lines.push(`**Reflection:** ${e.reflect}`, "");
      if (e.pray) lines.push(`**Prayer:** ${e.pray}`, "");
    }
    const blob = new Blob([`# Devotional Journal\n\n${lines.join("\n")}`], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `devotional-journal-${isoDate(new Date())}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- settings ----------
  function openSettings() {
    $("showVerses").checked = settings.showVerses;
    $("showHeadings").checked = settings.showHeadings;
    $("settingsDialog").showModal();
  }
  $("settingsDialog").addEventListener("close", () => {
    if ($("settingsDialog").returnValue !== "save") return;
    settings = {
      ...settings,
      showVerses: $("showVerses").checked,
      showHeadings: $("showHeadings").checked,
    };
    save(KEYS.settings, settings);
    render();
  });

  // ---------- be still ----------
  let stillTimer;
  $("stillBtn").addEventListener("click", () => {
    let n = 60;
    $("stillCount").textContent = n;
    $("stillDialog").showModal();
    clearInterval(stillTimer);
    stillTimer = setInterval(() => {
      n--;
      $("stillCount").textContent = n;
      if (n <= 0) { clearInterval(stillTimer); $("stillCount").textContent = "Amen"; }
    }, 1000);
  });
  $("stillClose").addEventListener("click", () => $("stillDialog").close());
  $("stillDialog").addEventListener("close", () => clearInterval(stillTimer));

  // ---------- navigation ----------
  $("prevDay").addEventListener("click", () => { current = addDays(current, -1); render(); });
  $("nextDay").addEventListener("click", () => {
    const today = startOfDay(new Date());
    if (current < today) { current = addDays(current, 1); render(); }
  });
  $("todayBtn").addEventListener("click", () => { current = startOfDay(new Date()); render(); });
  $("journalBtn").addEventListener("click", openJournal);
  $("journalClose").addEventListener("click", () => $("journalDialog").close());
  $("exportBtn").addEventListener("click", exportJournal);
  $("settingsBtn").addEventListener("click", openSettings);

  // When the app is reopened on a new morning, move to the new day.
  let lastSeen = isoDate(new Date());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const now = isoDate(new Date());
    if (now !== lastSeen) { lastSeen = now; current = startOfDay(new Date()); render(); }
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  render();
})();
