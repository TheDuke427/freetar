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

/* click a chord in the tab to see its diagram */
(function () {
  if (!document.querySelector(".tab")) return;

  let pop = null;
  let current = null;
  let diagramMap = null;

  const clean = (s) => (s || "").replace(/\u00a0/g, " ").trim();

  function diagrams() {
    if (!diagramMap) {
      diagramMap = {};
      document.querySelectorAll("#chordVisuals .d-grid > div").forEach((el) => {
        const name = clean(el.firstElementChild && el.firstElementChild.textContent);
        if (name) diagramMap[name] = el;
      });
    }
    return diagramMap;
  }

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

  function open(el) {
    close();
    const shown = chordName(el, false);
    const orig = chordName(el, true);
    const transposed = shown !== orig;
    const src = transposed ? null : diagrams()[orig];

    pop = document.createElement("div");
    pop.className = "ft-chord-pop";
    pop.setAttribute("role", "dialog");

    if (src) {
      pop.appendChild(src.cloneNode(true));
    } else {
      const note = document.createElement("div");
      note.className = "ft-note";
      note.textContent = transposed
        ? shown + ": no diagram while transposed"
        : shown + ": no diagram available";
      pop.appendChild(note);
    }

    document.body.appendChild(pop);
    current = el;
    place();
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
