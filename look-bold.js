/* Look "bold": the run goes through the gates. Decoration only: trace.js owns state, timing and words.
   The read lines stream out of the export and become one light. The light passes a gate that has evidence, is stopped
   by a gate that fails, and cannot go where the floor ends. Every step ends in pose(), which is also the still picture
   for "instant", pause, a hidden tab, reduced motion and a resize. */
(() => {
  "use strict";
  const root = document.getElementById("trace"), ol = document.getElementById("gates"), overall = document.getElementById("overall");
  const lines = document.getElementById("sheet-lines"), D = window.TRACE_DEMO;
  if (!root || !ol || !overall || !lines || !D || !("animate" in Element.prototype)) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const STEPS = ["export", "read", "gate1", "gate2", "team", "scan", "end"];
  const BAD = D.calls.forbidden.filter((t) => !D.calls.clean.includes(t));
  const S_DEEP = 1.0403, E_DEEP = 0.69, YH = 50, RISE = 75.7;                    // depth of the start and of the end of the floor, as in look-bold.css
  const mk = (cls) => { const n = document.createElement("i"); n.className = cls; return n; };
  const fx = document.createElement("div"); fx.className = "b-fx"; fx.setAttribute("aria-hidden", "true");
  const trail = mk("b-trail"), orb = mk("b-orb"), NS = "http://www.w3.org/2000/svg";
  const wires = document.createElementNS(NS, "svg"); wires.setAttribute("class", "b-wires");
  fx.append(wires, trail, orb); root.append(fx);

  let gen = 0, cur = Math.max(0, STEPS.indexOf(root.dataset.step)), stepped = false, G = null;
  const live = { timers: [], anims: [], nodes: [] };
  const later = (ms, fn) => { const g = gen; live.timers.push(setTimeout(() => { if (g === gen) fn(); }, ms)); };
  const anim = (node, frames, opt) => { const a = node.animate(frames, opt); live.anims.push(a); return a; };
  const temp = (cls) => { const n = mk(cls); fx.append(n); live.nodes.push(n); return n; };
  function clear() {
    gen += 1;
    live.timers.forEach(clearTimeout); live.anims.forEach((a) => a.cancel()); live.nodes.forEach((n) => n.remove());
    live.timers = []; live.anims = []; live.nodes = [];
    root.querySelectorAll(".b-wait").forEach((n) => n.classList.remove("b-wait"));
  }
  const bad = () => root.dataset.run === "forbidden", rec = () => root.dataset.records === "1";

  // ---- where things are, in the coordinates of #trace
  const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, s: a.s + (b.s - a.s) * t });
  const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  function geo() {
    const R = root.getBoundingClientRect(), O = ol.getBoundingClientRect(), lis = [...ol.children];
    if (lis.length < 6 || !O.width) return null;
    const mode = getComputedStyle(ol).getPropertyValue("--mode").trim() === "deep" ? "deep" : "rail";
    const g = { mode };
    if (mode === "deep") {
      const v = lis.map((li) => { const c = getComputedStyle(li); return [parseFloat(c.getPropertyValue("--f")), parseFloat(c.getPropertyValue("--s"))]; });
      const f0 = v[0][0], fv = (v[5][0] - f0 * v[5][1]) / (1 - v[5][1]);
      const top = lis[0].getBoundingClientRect().bottom - R.top, left = O.left - R.left;
      const P = (s) => ({ x: left + (fv - (fv - f0) * s) * O.width, y: top + YH + RISE * s, s });
      g.S = P(S_DEEP); g.E = P(E_DEEP); g.G = v.map((a) => P(a[1])); g.pad = 26;
      g.from = (p) => ({ x: p.x - 8, y: O.top - R.top + 6, s: p.s });                                         // a record comes from above
    } else {
      const x = O.left - R.left + 16;
      g.G = lis.map((li) => ({ x, y: li.getBoundingClientRect().top - R.top + 22, s: 1 }));
      g.S = { x, y: g.G[0].y - 26, s: 1 }; g.E = { x, y: lis[5].getBoundingClientRect().bottom - R.top - 8, s: 1 }; g.pad = 26;
      g.from = (p) => ({ x: p.x + Math.min(150, O.width - 40), y: p.y - 4, s: 1 });                                   // a record comes from the side
    }
    g.len = dist(g.S, g.E); g.ang = Math.atan2(g.E.y - g.S.y, g.E.x - g.S.x);
    g.before = (k) => { const a = k ? g.G[k - 1] : g.S, b = g.G[k]; return mix(b, a, Math.min(.8, g.pad * b.s / dist(a, b))); };
    return g;
  }
  const at = (p, k) => `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) scale(${(p.s * (k === undefined ? 1 : k)).toFixed(3)})`;
  const line = (g, p) => `translate(${g.S.x.toFixed(1)}px,${g.S.y.toFixed(1)}px) rotate(${g.ang.toFixed(4)}rad) scaleX(${p ? (dist(g.S, p) / g.len).toFixed(4) : 0})`;
  function restOf(i, g) {                                   // where the light stands when step i is over
    if (i < 1) return null;
    if (i === 1) return g.S;
    if (bad()) return g.before(0);
    if (i === 2) return mix(g.G[0], g.G[1], .5);
    if (i === 3) return mix(g.G[1], g.G[2], .6);
    if (!rec()) return g.before(2);
    return i === 4 ? mix(g.G[4], g.G[5], .5) : g.E;
  }
  function wire(g, show) {                                  // a quiet line from each line that names a tool to the place where the light starts
    wires.replaceChildren(); if (!g || !show) return;
    const R = root.getBoundingClientRect(), sh = lines.closest(".sheet").getBoundingClientRect(), n = (v) => v.toFixed(1);
    [...lines.querySelectorAll(".line-name")].filter((l) => l.offsetParent).forEach((l) => {
      const span = (node) => { const r = document.createRange(); r.selectNodeContents(node); return r.getBoundingClientRect(); };
      const t = span(l.querySelector("code")), y = t.top + t.height / 2 - R.top, side = g.S.x > sh.right - R.left;
      const x0 = side ? t.right - R.left + 7 : span(l.querySelector(".no")).left - R.left - 6, turn = side ? sh.right - R.left - 11 : g.S.x;
      const path = document.createElementNS(NS, "path"), dot = document.createElementNS(NS, "circle"), badLine = BAD.includes(l.dataset.tool);
      path.setAttribute("d", `M${n(x0)} ${n(y)}H${n(turn)}V${n(g.S.y)}H${n(g.S.x)}`);
      dot.setAttribute("cx", n(x0)); dot.setAttribute("cy", n(y)); dot.setAttribute("r", "1.8");
      if (badLine) { path.setAttribute("class", "is-bad"); dot.setAttribute("class", "is-bad"); }
      wires[badLine ? "append" : "prepend"](path, dot);
    });
  }
  const pulse = () => anim(wires, [{ opacity: .7 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .6 }, { opacity: .7 }], { duration: 900 });
  function pose(i) {
    G = geo(); if (!G) return;
    wire(G, i >= 1);
    root.dataset.bMode = G.mode;
    const p = restOf(i, G);
    orb.classList.toggle("has-bad", bad() && i >= 1); orb.classList.toggle("is-held", bad() && i >= 2);
    trail.style.width = G.len.toFixed(1) + "px"; trail.style.transform = line(G, p);
    orb.style.opacity = p ? "1" : "0"; if (p) orb.style.transform = at(p);
  }
  function still(i) {                                       // no movement: also switch the colour fades off for this frame
    clear(); root.classList.add("b-now"); pose(i);
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("b-now")));
  }

  // ---- the moving parts
  function move(pts, ms) {                                  // pts: [point, offset, easing to the next point]
    const opt = { duration: ms, easing: "linear" };
    anim(orb, pts.map((k) => ({ transform: at(k[0]), offset: k[1], easing: k[2] || "linear" })), opt);
    anim(trail, pts.map((k) => ({ transform: line(G, k[0]), offset: k[1], easing: k[2] || "linear" })), opt);
    const end = pts[pts.length - 1][0]; orb.style.transform = at(end); trail.style.transform = line(G, end);
  }
  const IN = "cubic-bezier(.4,0,.8,.6)", OUT = "cubic-bezier(.15,.55,.3,1)", SLAM = "cubic-bezier(.6,0,.95,.45)";
  function through(a, gate, b, ms, lit) {                   // fastest at the gate, which lights as the run crosses it
    const w = dist(a, gate) / (dist(a, gate) + dist(gate, b));
    move([[a, 0, IN], [gate, w, OUT], [b, 1]], ms); later(ms * w, lit);
  }
  function ring(p, fail) {
    const n = temp("b-ring" + (fail ? " is-fail" : "")), deep = G.mode === "deep";
    const sc = (k) => `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) scale(${(p.s * k * (deep ? .5 : 1)).toFixed(3)},${(p.s * k * (deep ? 1 : .5)).toFixed(3)})`;
    anim(n, [{ transform: sc(.7), opacity: .9 }, { transform: sc(deep ? 4.2 : 2.6), opacity: 0 }], { duration: 560, easing: "cubic-bezier(.2,.7,.3,1)", fill: "forwards" });
  }
  function card(p, ms, done) {                              // one of the team's records arrives at its gate
    const n = temp("b-card"), a = G.from(p), b = { x: p.x, y: p.y - 6 * p.s, s: p.s };
    anim(n, [{ transform: at(a) + " rotate(-14deg)", opacity: 0 }, { opacity: 1, offset: .25 }, { transform: at(b) + " rotate(0deg)", opacity: 1, offset: .86, easing: "linear" },
      { transform: at(b, .4), opacity: 0 }], { duration: ms / .86, easing: IN, fill: "forwards" });
    later(ms, done);
  }
  function land() {                                         // the last word comes down with weight
    const v = overall.dataset.verdict, hard = v !== "pass", ms = hard ? 600 : 680, hit = .55, wait = 140;
    anim(overall, [{ opacity: 0, transform: `translateY(-${hard ? 46 : 34}px) scale(${hard ? 1.2 : 1.12})`, easing: SLAM },
      { opacity: 1, transform: "translateY(0) scale(1)", offset: hit, easing: "cubic-bezier(.2,.8,.3,1)" },
      { opacity: 1, transform: `translateY(${hard ? 4 : 2}px) scale(1.02,${hard ? .93 : .97})`, offset: hit + .12, easing: "cubic-bezier(.3,0,.3,1)" },
      { opacity: 1, transform: "none" }], { duration: ms, delay: wait, fill: "backwards" });
    later(wait + ms * hit, () => {
      const R = root.getBoundingClientRect(), o = overall.getBoundingClientRect(), n = temp("b-shock");
      n.style.width = o.width.toFixed(0) + "px"; n.style.color = v === "pass" ? "#bce6c9" : v === "fail" ? "#ff9a52" : "#f4f7f3";
      const sc = (k) => `translate(${(o.left - R.left).toFixed(1)}px,${(o.bottom - R.top + 5).toFixed(1)}px) scaleX(${k})`;
      n.style.transformOrigin = "50% 50%";
      anim(n, [{ transform: sc(.5), opacity: .9 }, { transform: sc(hard ? 1.9 : 1.4), opacity: 0 }], { duration: 520, easing: "cubic-bezier(.15,.7,.3,1)", fill: "forwards" });
    });
  }

  // ---- one step of the story
  function play(d) {
    const g = G, lis = [...ol.children], clean = !bad(), records = rec();
    const hold = (k) => lis[k].classList.add("b-wait"), open = (k) => lis[k].classList.remove("b-wait");
    if (d.name === "export") {                              // the export arrives, line by line
      [...lines.children].filter((l) => l.offsetParent).forEach((l, n) =>
        anim(l, [{ opacity: 0, transform: "translateX(-10px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: n * 30, fill: "backwards", easing: "cubic-bezier(.23,1,.32,1)" }));
    } else if (d.name === "read") {                         // a reading line goes down the sheet; each read line sends a spark to the start
      const rows = [...lines.querySelectorAll(".line")].filter((l) => l.offsetParent);
      if (!rows.length) return;
      const R = root.getBoundingClientRect(), box = lines.getBoundingClientRect();
      const y0 = rows[0].getBoundingClientRect().top - R.top, y1 = rows[rows.length - 1].getBoundingClientRect().bottom - R.top, T = 1050, FLY = 400;
      rows.forEach((l) => l.classList.add("b-wait"));
      const head = temp("b-head"); head.style.width = box.width.toFixed(0) + "px";
      const hx = (box.left - R.left).toFixed(1);
      anim(head, [{ transform: `translate(${hx}px,${y0.toFixed(1)}px)`, opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .94 }, { transform: `translate(${hx}px,${y1.toFixed(1)}px)`, opacity: 0 }],
        { duration: T, easing: "linear", fill: "forwards" });
      let first = Infinity;
      rows.forEach((l) => {
        const r = l.getBoundingClientRect(), c = (l.querySelector("code") || l).getBoundingClientRect();
        const t = T * (r.top + r.height / 2 - R.top - y0) / Math.max(1, y1 - y0); first = Math.min(first, t);
        const a = { x: c.left - R.left + Math.min(c.width, 96), y: r.top + r.height / 2 - R.top, s: 1 };
        later(t, () => {
          l.classList.remove("b-wait");
          const n = temp("b-spark" + (BAD.includes(l.dataset.tool) ? " is-bad" : "")), turn = ` rotate(${Math.atan2(g.S.y - a.y, g.S.x - a.x).toFixed(3)}rad)`;
          anim(n, [{ transform: at(a) + turn + " scaleX(.3)", opacity: 0 }, { opacity: 1, offset: .15 }, { transform: at(g.S) + turn + " scaleX(1)", opacity: 1 }], { duration: FLY, easing: IN, fill: "forwards" }).onfinish = () => n.remove();
        });
      });
      orb.style.opacity = "1"; orb.style.transform = at(g.S); orb.classList.toggle("has-bad", !clean);
      later(T + 60, () => { wire(g, true); anim(wires, [{ opacity: 0 }, { opacity: .7 }], { duration: 380 }); });
      anim(orb, [{ transform: at(g.S, 0), opacity: 0 }, { transform: at(g.S, .3), opacity: 1, offset: .12 }, { transform: at(g.S, 1), opacity: 1 }],
        { duration: T - first + 120, delay: first + FLY - 60, fill: "backwards", easing: "cubic-bezier(.3,.6,.4,1)" });
    } else if (d.name === "gate1") {
      hold(0);
      if (clean) through(g.S, g.G[0], restOf(2, g), 1050, () => { open(0); ring(g.G[0]); pulse(); });
      else {                                                // stopped hard: the shutter is down before the run is through
        const stop = g.before(0), back = mix(stop, g.S, .42);
        move([[g.S, 0, SLAM], [stop, 1]], 340);
        later(340, () => {
          open(0); orb.classList.add("is-held"); ring(g.G[0], true); pulse();
          move([[stop, 0, "cubic-bezier(.1,.7,.3,1)"], [back, .34, "cubic-bezier(.4,0,.4,1)"], [stop, 1]], 560);
        });
      }
    } else if (d.name === "gate2") {
      hold(1);
      if (clean) through(restOf(2, g), g.G[1], restOf(3, g), 950, () => { open(1); ring(g.G[1]); pulse(); });
      else {                                                // the second engine replays the same call and stops it as well
        const a = g.before(0), b = g.before(1), n = temp("b-ghost");
        anim(n, [{ transform: at(a), opacity: 0 }, { opacity: 1, offset: .12 }, { transform: at(b), opacity: 1 }], { duration: 640, delay: 160, easing: SLAM, fill: "both" });
        later(800, () => { open(1); ring(g.G[1], true); pulse(); anim(n, [{ transform: at(b), opacity: 1 }, { transform: at(b, 1.8), opacity: 0 }], { duration: 300, fill: "forwards" }); });
      }
    } else if (d.name === "team") {
      [2, 3, 4].forEach(hold);
      if (records) {                                        // the records arrive, the floor goes on, the run goes through
        [2, 3, 4].forEach((k, n) => later(n * 170, () => card(g.G[k], 430, () => open(k))));
        if (clean) later(800, () => move([[restOf(3, g), 0, "cubic-bezier(.45,0,.3,1)"], [restOf(4, g), 1]], 1000));
      } else {                                              // the floor ends: the run can only stand at the edge
        const edge = g.before(2), from = restOf(3, g);
        if (clean) {
          move([[from, 0, OUT], [edge, 1]], 520);
          later(520, () => move([[edge, 0, "cubic-bezier(.2,.6,.3,1)"], [mix(edge, from, .3), .4, "cubic-bezier(.4,0,.4,1)"], [edge, 1]], 520));
        }
        [2, 3, 4].forEach((k, n) => later((clean ? 420 : 220) + n * 340, () => open(k)));
      }
    } else if (d.name === "scan") {
      hold(5);
      if (records) {
        card(g.G[5], 430, () => open(5));
        if (clean) later(520, () => move([[restOf(4, g), 0, "cubic-bezier(.45,0,.3,1)"], [g.E, 1]], 820));
      } else later(380, () => open(5));
    } else if (d.name === "end") land();
  }

  root.addEventListener("trace:step", (e) => {
    const d = e.detail; cur = d.index; stepped = true; setTimeout(() => { stepped = false; }, 0);
    if (d.instant || calm.matches || document.hidden) { still(cur); return; }
    clear(); pose(cur - 1); if (G) play(d);
  });
  root.addEventListener("trace:reset", () => still(-1));
  new MutationObserver(() => { if (root.dataset.phase === "paused" && !stepped) still(cur); }).observe(root, { attributes: true, attributeFilter: ["data-phase"] });
  document.addEventListener("visibilitychange", () => { if (document.hidden) still(cur); });
  calm.addEventListener("change", () => still(cur));
  // A new size means new places: stop every movement at once and stand still in the new layout.
  let sized = 0;
  window.addEventListener("resize", () => { clear(); cancelAnimationFrame(sized); sized = requestAnimationFrame(() => still(cur)); });
  window.addEventListener("load", () => { if (!live.anims.length && !live.timers.length) still(cur); });
  still(cur);
})();
