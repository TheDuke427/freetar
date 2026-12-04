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
