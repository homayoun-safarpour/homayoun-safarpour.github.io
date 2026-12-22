/* Home page, first screen: plays the small trace scene in the preview card once, when half of it can be seen.
   The light passes gates 1 and 2, goes to the third, finds no floor and stops; then the last word lands.
   The finished picture is plain CSS (hero-scene.css); this file only holds it back and lets it happen in order. */
(() => {
  "use strict";
  const card = document.querySelector("a.preview"), ol = card && card.querySelector("ol"), word = card && card.querySelector(".pv-end b");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!ol || !word || ol.children.length !== 6 || calm.matches || !("animate" in Element.prototype) || !("IntersectionObserver" in window) ||
      !window.CSS || !CSS.supports("width:1cqw")) return;
  const lis = [...ol.children]; let anims = [], timers = [], over = false;
  function finish() {                                        // the still picture, whatever was going on
    over = true; timers.forEach(clearTimeout); anims.forEach((a) => a.cancel()); anims = []; timers = [];
    lis.forEach((l) => l.classList.remove("hs-wait"));
  }
  const later = (ms, fn) => timers.push(setTimeout(() => { if (!over) fn(); }, ms));
  function play() {
    const q = ol.clientWidth / 100, T = 5900, DX = 40.19 * q, DY = 1.68 * q, EASE = "cubic-bezier(.45,0,.3,1)";
    const orb = (t, k) => `translate(${((t - 1) * DX).toFixed(1)}px,${((1 - t) * DY).toFixed(1)}px) scale(${(((1.0403 - .1553 * t) / .885) * (k === undefined ? 1 : k)).toFixed(3)})`;
    const path = (t) => `rotate(-2.394deg) scaleX(${t})`;
    // [ms, place on the way from the start (0) to the edge of the floor (1), easing to the next]
    const way = [[0, 0], [600, 0, EASE], [1600, .5], [1900, .5, EASE], [2900, .86], [3200, .86, "cubic-bezier(.15,.55,.3,1)"], [3750, 1, "cubic-bezier(.2,.6,.3,1)"],
      [4000, .93, "cubic-bezier(.4,0,.4,1)"], [4350, 1], [T, 1]];
    try {
      anims.push(ol.animate(way.map((w, n) => ({ transform: orb(w[1], n ? 1 : 0), opacity: n ? 1 : 0, offset: w[0] / T, easing: n ? w[2] || "linear" : "cubic-bezier(.3,.6,.4,1)" })),
        { duration: T, pseudoElement: "::after", fill: "backwards" }));
      anims.push(ol.animate(way.map((w) => ({ transform: path(w[1]), offset: w[0] / T, easing: w[2] || "linear" })), { duration: T, pseudoElement: "::before", fill: "backwards" }));
    } catch (e) { finish(); return; }
    [1120, 2500, 3900, 4200, 4500, 4850].forEach((ms, k) => later(ms, () => lis[k].classList.remove("hs-wait")));
    anims.push(word.animate([{ opacity: 0, transform: "translateY(-30px) scale(1.2)", easing: "cubic-bezier(.6,0,.95,.45)" }, { opacity: 1, transform: "translateY(0) scale(1)", offset: .55, easing: "cubic-bezier(.2,.8,.3,1)" },
      { opacity: 1, transform: "translateY(3px) scale(1.02,.93)", offset: .67, easing: "cubic-bezier(.3,0,.3,1)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: 5150, fill: "backwards" }));
    later(T + 100, finish);
  }
  lis.forEach((l) => l.classList.add("hs-wait"));              // start: nothing decided yet, no light, no last word
  let hold;
  try {
    hold = [ol.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, pseudoElement: "::after", fill: "both" }), ol.animate([{ transform: "rotate(-2.394deg) scaleX(0)" }, { transform: "rotate(-2.394deg) scaleX(0)" }], { duration: 1, pseudoElement: "::before", fill: "both" }),
      word.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "both" })];
  } catch (e) { finish(); return; }
  anims.push(...hold);
  const seen = new IntersectionObserver((en) => {
    if (over || !en.some((x) => x.intersectionRatio >= .5)) return;
    seen.disconnect(); hold.forEach((a) => a.cancel()); anims = []; play();
  }, { threshold: .5 });
  seen.observe(card);
  document.addEventListener("visibilitychange", () => { if (document.hidden && !over) { seen.disconnect(); finish(); } });
  calm.addEventListener("change", () => { if (calm.matches && !over) { seen.disconnect(); finish(); } });
  window.addEventListener("resize", () => { if (!over && timers.length) finish(); });
})();
