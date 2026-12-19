(() => {
  "use strict";

  const PLAN = window.PLAN;
  const KEYS = {
    entries: "devo.entries",
    settings: "devo.settings",
    cache: "devo.passageCache",
  };
  const CACHE_LIMIT = 5; // the ESV API terms limit how much text may be kept locally

  const $ = (id) => document.getElementById(id);
  const load = (k, fallback) => {
    try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; }
  };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  let settings = Object.assign({ apiKey: "", showVerses: true, showHeadings: false }, load(KEYS.settings, {}));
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
  function readingFor(d) { return PLAN[(dayOfYear(d) - 1) % PLAN.length]; }

  // ---------- render ----------
  function render() {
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

    $("dayNum").textContent = dayOfYear(current);
    $("streak").textContent = streakText();
    $("title").textContent = reading.title;
    $("ref").textContent = reading.ref;
    $("question").textContent = reading.question;
    $("esvLink").href = "https://www.esv.org/" + encodeURIComponent(reading.ref).replace(/%20/g, "+");

    $("observe").value = entry.observe || "";
    $("reflect").value = entry.reflect || "";
    $("pray").value = entry.pray || "";
    setDone(!!entry.done);
    $("saved").textContent = entry.updated ? "Saved on this device." : "";

    loadPassage(reading.ref);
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
  function showNotice(nodes) {
    const box = $("passage");
    box.replaceChildren();
    const div = document.createElement("div");
    div.className = "notice";
    div.append(...nodes);
    box.append(div);
  }

  function renderPassageText(text) {
    const box = $("passage");
    box.replaceChildren();
    // Split out verse markers like "[16]" so they can be styled, without using innerHTML.
    const parts = text.split(/\[(\d+)\]\s?/);
    parts.forEach((part, i) => {
      if (i % 2 === 1) {
        if (!settings.showVerses) return;
        const s = document.createElement("span");
        s.className = "vn";
        s.textContent = part;
        box.append(s);
      } else if (part) {
        box.append(document.createTextNode(part));
      }
    });
  }

  function cleanText(raw) {
    // Drop leading blank lines and trailing whitespace; keep poetry indentation.
    return raw.replace(/^\s*\n/, "").replace(/\s+$/, "").replace(/\n{3,}/g, "\n\n");
  }

  let loadToken = 0;
  async function loadPassage(ref) {
    const token = ++loadToken;
    if (!settings.apiKey) {
      const btn = document.createElement("button");
      btn.className = "link-btn";
      btn.textContent = "Add your ESV API key";
      btn.onclick = openSettings;
      showNotice([
        document.createTextNode(`Read ${ref} in your Bible or on esv.org, or `),
        btn,
        document.createTextNode(" to show the text here."),
      ]);
      return;
    }

    const cacheKey = `${ref}|${settings.showHeadings ? 1 : 0}`;
    const cache = load(KEYS.cache, []);
    const hit = cache.find((c) => c.key === cacheKey);
    if (hit) { renderPassageText(hit.text); return; }

    showNotice([document.createTextNode("Loading…")]);
    const params = new URLSearchParams({
      q: ref,
      "include-passage-references": "false",
      "include-verse-numbers": "true",
      "include-first-verse-numbers": "true",
      "include-footnotes": "false",
      "include-footnote-body": "false",
      "include-headings": String(settings.showHeadings),
      "include-short-copyright": "false",
      "include-copyright": "false",
      "indent-poetry": "true",
      "indent-paragraphs": "2",
    });
    try {
      const res = await fetch(`https://api.esv.org/v3/passage/text/?${params}`, {
        headers: { Authorization: `Token ${settings.apiKey}` },
      });
      if (res.status === 401 || res.status === 403) throw new Error("The ESV API did not accept your key. Check it in Settings.");
      if (!res.ok) throw new Error(`The ESV API returned an error (${res.status}).`);
      const data = await res.json();
      const text = cleanText((data.passages || []).join("\n\n"));
      if (!text) throw new Error("No text came back for this passage.");
      if (token !== loadToken) return;
      renderPassageText(text);
      const next = [{ key: cacheKey, text }, ...cache.filter((c) => c.key !== cacheKey)].slice(0, CACHE_LIMIT);
      save(KEYS.cache, next);
    } catch (err) {
      if (token !== loadToken) return;
      const msg = err instanceof TypeError
        ? "Couldn't reach the ESV API. Check your connection, or use the esv.org link below."
        : err.message;
      showNotice([document.createTextNode(msg)]);
    }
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
    $("apiKey").value = settings.apiKey;
    $("showVerses").checked = settings.showVerses;
    $("showHeadings").checked = settings.showHeadings;
    $("settingsDialog").showModal();
  }
  $("settingsDialog").addEventListener("close", () => {
    if ($("settingsDialog").returnValue !== "save") return;
    settings = {
      apiKey: $("apiKey").value.trim(),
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
