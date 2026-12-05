(function () {
  const wrap = document.querySelector(".table-responsive");
  const body = document.querySelector("#results tbody");
  if (!wrap || !body || body.children.length) return;

  const msg = document.createElement("div");
  msg.className = "ft-empty";
  msg.textContent = window.location.pathname === "/"
    ? "No favorites yet. Search for a song, open a tab, and tap the star to save it here."
    : "No results found.";
  wrap.replaceWith(msg);
})();

/* chord diagrams: SVG renderer, "Show chords" grid, click-a-chord popup */
(function () {
  const dataEl = document.getElementById("ft-chords");
  if (!dataEl) return;

  let chords = {};
  try { chords = JSON.parse(dataEl.textContent) || {}; } catch (e) { chords = {}; }

  function svg(v) {
    // UG lists strings high e first; flip so the low E is on the left
    const frets = v.frets.map(Number).reverse();
    const fingers = (v.fingers || []).map(Number).reverse();
    const n = frets.length;
    const bars = (v.listCapos || []).map((b) => ({
      fret: Number(b.fret),
      finger: Number(b.finger),
      from: n - 1 - Number(b.lastString),
      to: n - 1 - Number(b.startString),
    }));

    const fretted = frets.filter((f) => f > 0);
    const maxF = fretted.length ? Math.max(...fretted) : 1;
    const base = Number(v.fret) > 0 ? Number(v.fret) : (fretted.length ? Math.min(...fretted) : 1);
    const rows = Math.max(4, maxF - base + 1);

    const SP = 14, FH = 18, L = 34, T = 24, R = 7;
    const gridW = (n - 1) * SP;
    const W = L + gridW + 12;
    const H = T + rows * FH + 6;
    const x = (c) => L + c * SP;
    const y = (f) => T + (f - base + 0.5) * FH;

    let s = "";
    s += base === 1
      ? `<rect class="nut" x="${L}" y="${T - 3}" width="${gridW}" height="4"/>`
      : `<line class="line" x1="${L}" y1="${T}" x2="${L + gridW}" y2="${T}"/>`;
    for (let r = 1; r <= rows; r++) {
      s += `<line class="line" x1="${L}" y1="${T + r * FH}" x2="${L + gridW}" y2="${T + r * FH}"/>`;
    }
    for (let c = 0; c < n; c++) {
      s += `<line class="line" x1="${x(c)}" y1="${T}" x2="${x(c)}" y2="${T + rows * FH}"/>`;
    }
    if (base > 1) {
      s += `<text class="lbl" x="${L - R - 4}" y="${y(base)}" dy=".35em">${base}fr</text>`;
    }

    // muted (x) and open (o) markers above the nut
    frets.forEach((f, c) => {
      const my = T - 11;
      if (f < 0) s += `<path class="mark" d="M${x(c) - 3.5} ${my - 3.5}l7 7m0 -7l-7 7"/>`;
      else if (f === 0) s += `<circle class="mark" cx="${x(c)}" cy="${my}" r="3.5"/>`;
    });

    // barres
    bars.forEach((b) => {
      if (b.fret < base || b.to < b.from) return;
      const w = (b.to - b.from) * SP + 2 * R;
      s += `<rect class="dot" x="${x(b.from) - R}" y="${y(b.fret) - R}" width="${w}" height="${2 * R}" rx="${R}"/>`;
      if (b.finger > 0) s += `<text class="num" x="${x(b.from)}" y="${y(b.fret)}" dy=".35em">${b.finger}</text>`;
    });

    // fretted notes the barre does not already cover
    frets.forEach((f, c) => {
      if (f <= 0 || f < base) return;
      if (bars.some((b) => b.fret === f && c >= b.from && c <= b.to)) return;
      s += `<circle class="dot" cx="${x(c)}" cy="${y(f)}" r="${R}"/>`;
      if (fingers[c] > 0) s += `<text class="num" x="${x(c)}" y="${y(f)}" dy=".35em">${fingers[c]}</text>`;
    });

    return `<svg class="ft-dia" viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
  }

  // "Show chords" grid: first fingering of every chord in the tab
  const grid = document.querySelector("#chordVisuals .d-grid");
  if (grid) {
    grid.innerHTML = "";
    grid.style.gridGap = "1.25rem";
    grid.style.gridTemplateColumns = "repeat(auto-fill, minmax(110px, 1fr))";
    Object.keys(chords).forEach((name) => {
      const v = chords[name] && chords[name][0];
      if (!v || !Array.isArray(v.frets)) return;
      const item = document.createElement("div");
      item.className = "text-center";
      item.innerHTML = '<div class="fw-semibold mb-1"></div>' + svg(v);
      item.firstChild.textContent = name;
      grid.appendChild(item);
    });
  }

  // click a chord in the tab to see its diagram
  if (!document.querySelector(".tab")) return;

  let pop = null;
  let current = null;
  let variants = [];
  let idx = 0;
  let shownName = "";

  const clean = (s) => (s || "").replace(/\u00a0/g, " ").trim();

  // original = name as written in the tab, before any transposing
  function chordName(el, original) {
    const part = (n) => {
      if (!n) return "";
      const o = n.getAttribute("data-original");
      return clean(original && o !== null ? o : n.textContent);
    };
    const qual = el.querySelector(".chord-quality");
    const bass = el.querySelector(".chord-bass");
    return part(el.querySelector(".chord-root")) +
           clean(qual && qual.textContent) +
           (bass ? "/" + part(bass) : "");
  }

  function place() {
    if (!pop || !current) return;
    const r = current.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, document.documentElement.clientWidth - w - 8));
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
    pop.style.left = left + window.scrollX + "px";
    pop.style.top = top + window.scrollY + "px";
  }

  function close() {
    if (pop) pop.remove();
    pop = null;
    current = null;
  }

  function draw() {
    pop.innerHTML =
      '<div class="ft-pop-head"><strong></strong>' +
      (variants.length > 1
        ? '<span class="ft-pop-nav">' +
          '<button type="button" data-step="-1" aria-label="Previous fingering">&lsaquo;</button>' +
          "<span>" + (idx + 1) + "/" + variants.length + "</span>" +
          '<button type="button" data-step="1" aria-label="Next fingering">&rsaquo;</button></span>'
        : "") +
      "</div>" + svg(variants[idx]);
    pop.querySelector("strong").textContent = shownName;
    place();
  }

  function open(el) {
    close();
    const shown = chordName(el, false);
    const orig = chordName(el, true);
    const list = shown === orig && Array.isArray(chords[orig])
      ? chords[orig].filter((v) => v && Array.isArray(v.frets))
      : [];

    pop = document.createElement("div");
    pop.className = "ft-chord-pop";
    pop.setAttribute("role", "dialog");
    pop.addEventListener("click", (e) => {
      e.stopPropagation();
      const b = e.target.closest("button[data-step]");
      if (!b) return;
      idx = (idx + Number(b.dataset.step) + variants.length) % variants.length;
      draw();
    });
    document.body.appendChild(pop);
    current = el;
    shownName = shown;

    if (list.length) {
      variants = list;
      idx = 0;
      draw();
    } else {
      pop.innerHTML = '<div class="ft-note"></div>';
      pop.firstChild.textContent = shown !== orig
        ? shown + ": no diagram while transposed"
        : shown + ": no diagram available";
      place();
    }
  }

  document.addEventListener("click", (e) => {
    const el = e.target.closest(".tab .chord");
    if (el) {
      if (el === current) close(); else open(el);
      return;
    }
    if (pop && !pop.contains(e.target)) close();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  window.addEventListener("resize", place);
})();

/* favorites sync with the server */
(function () {
  const KEY = "favorites";
  const readLocal = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  };
  const keysOf = (o) => Object.keys(o).sort().join("\n");
  const api = (method, url, body) => fetch(url || "/api/favorites", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });

  // starring or unstarring: custom.js has already updated localStorage by now
  document.querySelectorAll(".favorite").forEach((el) => {
    el.addEventListener("click", () => {
      const url = el.getAttribute("data-url");
      const favs = readLocal();
      const req = url in favs
        ? api("POST", null, favs[url])
        : api("DELETE", "/api/favorites?url=" + encodeURIComponent(url));
      req.catch(() => {});
    });
  });

  // the stock import replaces localStorage then reloads; mark it so that import wins once
  if (typeof window.importFavorites === "function") {
    const orig = window.importFavorites;
    window.importFavorites = function (input) {
      if (input && input.files && input.files[0]) sessionStorage.setItem("ft_import", "1");
      return orig.call(this, input);
    };
  }

  async function sync() {
    let server;
    try {
      const r = await api("GET");
      if (!r.ok) return;
      server = await r.json();
    } catch (e) { return; }

    const local = readLocal();
    let result = server;

    if (sessionStorage.getItem("ft_import")) {
      sessionStorage.removeItem("ft_import");
      let imported = null;
      try { imported = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
      if (imported && typeof imported === "object" && !Array.isArray(imported)) {
        const r = await api("PUT", null, imported);
        if (!r.ok) return;
        result = imported;
      }
    } else if (!localStorage.getItem("ft_fav_synced")) {
      // first sync from this browser: merge, server entries win
      result = Object.assign({}, local, server);
      if (Object.keys(result).length !== Object.keys(server).length) {
        const r = await api("PUT", null, result);
        if (!r.ok) return;
      }
    }
    localStorage.setItem("ft_fav_synced", "1");

    if (keysOf(result) !== keysOf(local)) {
      localStorage.setItem(KEY, JSON.stringify(result));
      if (!sessionStorage.getItem("ft_reloaded")) {
        sessionStorage.setItem("ft_reloaded", "1");
        location.reload();
      }
    } else {
      sessionStorage.removeItem("ft_reloaded");
    }
  }

  sync().catch(() => {});
})();

/* sort control for the favorites / search results table */
(function () {
  const body = document.querySelector("#results tbody");
  const wrap = document.querySelector(".table-responsive");
  if (!body || !wrap || body.children.length < 2) return;

  const home = window.location.pathname === "/";
  const KEY = "ft_sort_home";
  const MODES = ["default", "artist", "song"];
  const original = Array.from(body.children);

  const text = (row, cls) => {
    const el = row.querySelector("td." + cls);
    return (el ? el.textContent : "").replace(/\s+/g, " ").trim();
  };
  const artistKey = (row) => text(row, "artist").replace(/^the\s+/i, "");
  const cmp = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

  function apply(mode) {
    const rows = original.slice();
    if (mode === "artist") {
      rows.sort((a, b) => cmp(artistKey(a), artistKey(b)) || cmp(text(a, "song"), text(b, "song")));
    } else if (mode === "song") {
      rows.sort((a, b) => cmp(text(a, "song"), text(b, "song")) || cmp(artistKey(a), artistKey(b)));
    }
    rows.forEach((r) => body.appendChild(r));
  }

  const bar = document.createElement("div");
  bar.className = "ft-sortbar d-print-none";
  bar.innerHTML =
    '<label for="ft-sort">Sort by</label>' +
    '<select id="ft-sort" class="form-select form-select-sm">' +
    '<option value="default">Default</option>' +
    '<option value="artist">Artist</option>' +
    '<option value="song">Song</option></select>';
  wrap.parentNode.insertBefore(bar, wrap);

  const sel = bar.querySelector("select");
  let saved = "default";
  if (home) {
    try { saved = localStorage.getItem(KEY) || "default"; } catch (e) {}
  }
  if (!MODES.includes(saved)) saved = "default";
  sel.value = saved;
  apply(saved);

  sel.addEventListener("change", () => {
    apply(sel.value);
    if (home) {
      try { localStorage.setItem(KEY, sel.value); } catch (e) {}
    }
  });
})();
