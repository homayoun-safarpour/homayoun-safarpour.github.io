/* Folded parts: links and old addresses open the part they point to; the drawings inside get their size when it opens. */
(() => {
  "use strict";
  const openFor = (id) => {
    const target = id && document.getElementById(id);
    if (!target) return null;
    for (let node = target; node; node = node.parentElement) if (node.tagName === "DETAILS") node.open = true;
    const inside = target.querySelector(":scope > details.fold");
    if (inside) inside.open = true;
    return target;
  };
  const go = (id) => { const target = openFor(id); if (target) requestAnimationFrame(() => target.scrollIntoView({ block: "start" })); };
  document.querySelectorAll("details").forEach((d) => d.addEventListener("toggle", () => { if (d.open) window.dispatchEvent(new Event("resize")); }));
  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (link) go(decodeURIComponent(link.hash.slice(1)));
  });
  window.addEventListener("hashchange", () => go(decodeURIComponent(location.hash.slice(1))));
  if (location.hash.length > 1) go(decodeURIComponent(location.hash.slice(1)));
  // A search or a filter looks through all tools, also the folded ones.
  const more = document.getElementById("more-tools"), search = document.getElementById("search");
  if (more) {
    if (search) search.addEventListener("input", () => { if (search.value.trim()) more.open = true; });
    document.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => { if (b.dataset.filter !== "all") more.open = true; }));
  }
  const copy = document.getElementById("door-copy"), line = document.getElementById("door-install");
  if (copy && line) copy.hidden = false;
  if (copy && line) copy.addEventListener("click", async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(line.textContent); } catch (error) { ok = false; getSelection().selectAllChildren(line); }
    copy.textContent = ok ? "Copied" : "Press Ctrl+C";
    setTimeout(() => { copy.textContent = "Copy"; }, 2000);
  });
})();
