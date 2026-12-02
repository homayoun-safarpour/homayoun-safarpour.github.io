// Scroll-driven 3D background. Replaces net3d.js as the module site.js loads.
// One fixed canvas sits behind the whole page, on the paper colour. The same points move between formations
// chosen by the section in view; nothing is inserted into the page, so its layout and length are unchanged.
// The first screen keeps today's look; from there on the scene stays at a steady, soft strength.
// Loaded only after the page has drawn, only where WebGL works, and never when the visitor asks for reduced motion.
// Library: three.js r165 (MIT), vendored in vendor/ so nothing is fetched from another site.
// The pure parts (formations, blend, chapters, framing, level choice) touch neither window nor document at import
// time, so Node can test them.

export const DEFAULT_LEVEL = "bold";
export const LEVELS = ["calm", "medium", "bold"];
export const COUNT = 420;
export const FORMATIONS = ["network", "layers", "rings", "clusters", "constellation", "settle"];

// Strength on paper: the site's dark green, no additive blending.
const POINT_SIZE = 0.085;
const POINT_STEADY = 0.55;
const LINE_STEADY = 0.22;
const LINE_WARM = 0.26;

// The site's own colours (see :root in style.css).
export const COLOURS = { green: 0x174e3d, warm: 0xad740d, glow: 0xff963c, mint: 0xbce6c9, warmPale: 0xeadab0, paper: 0xf8f7f2, dark: 0x172520, panel: 0x20322b };

// Section to formation. Keys are the id of a section, or its first class when it has no id.
// Sections nested inside another section (explore, demo, audit, twin) are listed for completeness; at run time the
// top-level sections of main set the formation, so a nested one follows its parent.
export const SECTION_MAP = {
  hero: "network", proof: "network",
  explore: "layers", demo: "layers",
  how: "rings", audit: "rings", "after-audit": "rings",
  sources: "clusters", research: "clusters", twin: "clusters",
  layers: "layers",
  projects: "constellation",
  workflow: "settle",
};

// Look of each formation: point size, point and line strength, spin and sway of the cloud, and the share of warm tone.
export const LOOK = {
  network: { size: 0.085, point: 1, line: 1, spin: 1, sway: 0, tone: 0 },
  layers: { size: 0.075, point: 0.9, line: 1, spin: 0, sway: 0.05, tone: 0.15 },
  rings: { size: 0.08, point: 0.95, line: 1, spin: 0, sway: 0.03, tone: 0.25 },
  clusters: { size: 0.09, point: 1, line: 1, spin: 0, sway: 0.12, tone: 0.1 },
  constellation: { size: 0.07, point: 0.8, line: 1, spin: 0, sway: 0.06, tone: 0.4 },
  settle: { size: 0.07, point: 0.55, line: 0, spin: 0, sway: 0.08, tone: 0 },
};

const LAYER_GAP = 1.5;
const LAYER_W = 11;
const LAYER_D = 6;
const LAYER_COLS = 12;
const RING_GAP = 3.6;
const RING_RADIUS = 2.7;
const CAM_REST = 9;
const NODE_MAX = 64;
const CLUSTER_CENTRES = [[-5, 2.2, -1], [5, 2.4, 1], [-4.8, -2.4, 1.5], [5, -2.2, -1.5]];
const SETTLE_COLS = 28;

export const smoothstep = (t) => { const x = t < 0 ? 0 : t > 1 ? 1 : t; return x * x * (3 - 2 * x); };

// Small seeded random numbers, so every visit and every test sees the same points.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (rand) => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(Math.PI * 2 * rand());

// The loose network: the point generation of the earlier network module, seeded.
const networkCache = new Map();
function networkPoints(count) {
  if (networkCache.has(count)) return networkCache.get(count);
  const rand = seeded(7);
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const u = rand() * 2 - 1;
    const angle = rand() * Math.PI * 2;
    const radius = 3.4 * Math.cbrt(rand());
    const ring = Math.sqrt(1 - u * u);
    out[i * 3] = radius * ring * Math.cos(angle) * 1.9;
    out[i * 3 + 1] = radius * u * 0.95;
    out[i * 3 + 2] = radius * ring * Math.sin(angle);
  }
  networkCache.set(count, out);
  return out;
}

// Points split into `groups` equal groups by their rank along one axis of the network, so groups form
// without points crossing the whole cloud.
function groupsOn(net, count, axis, groups) {
  const order = Array.from({ length: count }, (_, i) => i).sort((p, q) => net[p * 3 + axis] - net[q * 3 + axis]);
  const out = Array.from({ length: groups }, () => []);
  order.forEach((index, place) => out[Math.min(groups - 1, Math.floor((place * groups) / count))].push(index));
  return out;
}

// Constellation nodes on an ellipse, so a ring through them reads at a glance.
export function nodePositions(nodes) {
  const out = new Float32Array(nodes * 3);
  for (let k = 0; k < nodes; k += 1) {
    const angle = (k / nodes) * Math.PI * 2;
    out[k * 3] = Math.cos(angle) * 5.2;
    out[k * 3 + 1] = Math.sin(angle) * 2.5;
    out[k * 3 + 2] = ((k % 3) - 1) * 0.6;
  }
  return out;
}

// One generator per formation. Each returns count * 3 numbers (x, y, z per point).
export function generate(name, count = COUNT, opts = {}) {
  const net = networkPoints(count);
  const out = new Float32Array(count * 3);
  const rand = seeded(11 + FORMATIONS.indexOf(name));
  if (name === "network") { out.set(net); return out; }
  if (name === "layers") {
    // Five planes by height; on each plane a regular grid (columns by network x, rows by network z).
    groupsOn(net, count, 1, 5).forEach((members, plane) => {
      members.sort((p, q) => net[p * 3] - net[q * 3]);
      for (let c = 0; c < LAYER_COLS; c += 1) {
        const col = members.slice(Math.floor((c * members.length) / LAYER_COLS), Math.floor(((c + 1) * members.length) / LAYER_COLS));
        col.sort((p, q) => net[p * 3 + 2] - net[q * 3 + 2]);
        col.forEach((i, r) => {
          out[i * 3] = -LAYER_W / 2 + (LAYER_W * c) / (LAYER_COLS - 1);
          out[i * 3 + 1] = (plane - 2) * LAYER_GAP;
          out[i * 3 + 2] = col.length > 1 ? -LAYER_D / 2 + (LAYER_D * r) / (col.length - 1) : 0;
        });
      }
    });
    return out;
  }
  if (name === "rings") {
    // Six hoops along the depth axis; points evenly spaced round each hoop.
    groupsOn(net, count, 2, 6).forEach((members, ring) => {
      members.sort((p, q) => Math.atan2(net[p * 3 + 1], net[p * 3]) - Math.atan2(net[q * 3 + 1], net[q * 3]));
      members.forEach((i, k) => {
        const angle = (Math.PI * 2 * k) / members.length + (rand() - 0.5) * 0.02;
        const radius = RING_RADIUS + (rand() - 0.5) * 0.06;
        out[i * 3] = Math.cos(angle) * radius;
        out[i * 3 + 1] = Math.sin(angle) * radius;
        out[i * 3 + 2] = -ring * RING_GAP + 0;
      });
    });
    return out;
  }
  if (name === "clusters") {
    for (let i = 0; i < count; i += 1) {
      const c = CLUSTER_CENTRES[(net[i * 3] > 0 ? 1 : 0) + (net[i * 3 + 1] > 0 ? 2 : 0)];
      for (let a = 0; a < 3; a += 1) out[i * 3 + a] = c[a] + net[i * 3 + a] * 0.1 + gauss(rand) * 0.4;
    }
    return out;
  }
  if (name === "constellation") {
    const nodes = Math.max(3, Math.min(NODE_MAX, Math.floor(opts.nodes) || 8));
    const spots = nodePositions(nodes);
    for (let i = 0; i < count; i += 1) {
      if (i < nodes) { out.set(spots.subarray(i * 3, i * 3 + 3), i * 3); continue; }
      // Small points close to a node, spread evenly over the nodes.
      const node = (i - nodes) % nodes, r = 0.4 + rand() * 0.45, a = rand() * Math.PI * 2, tilt = rand() * Math.PI;
      out[i * 3] = spots[node * 3] + Math.cos(a) * r;
      out[i * 3 + 1] = spots[node * 3 + 1] + Math.sin(a) * r * Math.cos(tilt);
      out[i * 3 + 2] = spots[node * 3 + 2] + Math.sin(a) * r * Math.sin(tilt);
    }
    return out;
  }
  if (name === "settle") {
    // A wide flat grid near the bottom of the view.
    groupsOn(net, count, 0, SETTLE_COLS).forEach((members, c) => {
      members.sort((p, q) => net[p * 3 + 2] - net[q * 3 + 2]);
      members.forEach((i, r) => {
        out[i * 3] = -10 + (20 * c) / (SETTLE_COLS - 1);
        out[i * 3 + 1] = -2.6;
        out[i * 3 + 2] = members.length > 1 ? -5 + (8 * r) / (members.length - 1) : 0;
      });
    });
    return out;
  }
  throw new Error("unknown formation " + name);
}

// Fixed outlines (not tied to points): a thin rectangle round each of the five planes.
export function outlineVertices(name) {
  if (name !== "layers") return new Float32Array(0);
  const out = [], x = LAYER_W / 2 + 0.35, z = LAYER_D / 2 + 0.35;
  for (let p = 0; p < 5; p += 1) {
    const y = (p - 2) * LAYER_GAP;
    const c = [[-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]];
    for (let k = 0; k < 4; k += 1) out.push(...c[k], ...c[(k + 1) % 4]);
  }
  return Float32Array.from(out);
}

// Line pairs (flat index list) for one formation.
function nearest(pos, i, k, only) {
  const bestD = [Infinity, Infinity, Infinity], bestJ = [-1, -1, -1];
  const ax = pos[i * 3], ay = pos[i * 3 + 1], az = pos[i * 3 + 2];
  for (let j = 0; j < only; j += 1) {
    if (j === i) continue;
    const dx = pos[j * 3] - ax, dy = pos[j * 3 + 1] - ay, dz = pos[j * 3 + 2] - az;
    const d = dx * dx + dy * dy + dz * dz;
    let slot = k;
    while (slot > 0 && d < bestD[slot - 1]) slot -= 1;
    if (slot >= k) continue;
    for (let s = k - 1; s > slot; s -= 1) { bestD[s] = bestD[s - 1]; bestJ[s] = bestJ[s - 1]; }
    bestD[slot] = d; bestJ[slot] = j;
  }
  return bestJ.slice(0, k).filter((j) => j >= 0);
}
export function linePairs(name, pos, count, nodes = 0) {
  const green = [], warm = [];
  if (name === "settle" || name === "layers") return { green: new Uint16Array(0), warm: new Uint16Array(0) };
  if (name === "rings") {
    // A closed loop through the points of each hoop, in angle order.
    const hoops = new Map();
    for (let i = 0; i < count; i += 1) {
      const key = pos[i * 3 + 2].toFixed(3);
      if (!hoops.has(key)) hoops.set(key, []);
      hoops.get(key).push(i);
    }
    for (const members of hoops.values()) {
      members.sort((p, q) => Math.atan2(pos[p * 3 + 1], pos[p * 3]) - Math.atan2(pos[q * 3 + 1], pos[q * 3]));
      members.forEach((i, k) => green.push(i, members[(k + 1) % members.length]));
    }
  } else if (name === "constellation") {
    // A ring through the nodes, plus a few cross links.
    for (let k = 0; k < nodes; k += 1) {
      green.push(k, (k + 1) % nodes);
      if (nodes > 5 && k % 3 === 0) warm.push(k, (k + 4) % nodes);
    }
  } else {
    for (let i = 0; i < count; i += 4) {
      for (const j of nearest(pos, i, 3, count)) (i % 28 === 0 ? warm : green).push(i, j);
    }
  }
  return { green: Uint16Array.from(green), warm: Uint16Array.from(warm) };
}

// Positions part-way between two formations.
export function morph(a, b, t, out) {
  const n = out.length;
  for (let i = 0; i < n; i += 1) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

// Formation for one section: by id first, then by class.
export function formationFor(id, classes = []) {
  if (id && SECTION_MAP[id]) return SECTION_MAP[id];
  for (const name of classes) if (SECTION_MAP[name]) return SECTION_MAP[name];
  return null;
}

// Section bounds. tops = page y of each section start (first one forced to 0). The blend window around each
// boundary is at most `band` each side and never more than half of either neighbouring section.
export function makeBounds(tops, total, band) {
  const n = tops.length;
  const start = tops.map((y, i) => (i === 0 ? 0 : y));
  for (let i = 1; i < n; i += 1) start[i] = Math.max(start[i], start[i - 1]);
  const height = (i) => Math.max(0, (i + 1 < n ? start[i + 1] : Math.max(total, start[i])) - start[i]);
  const bounds = [], halves = [];
  for (let k = 0; k + 1 < n; k += 1) {
    bounds.push(start[k + 1]);
    halves.push(Math.max(0, Math.min(band, height(k) / 2, height(k + 1) / 2)));
  }
  return { bounds, halves };
}

// Which formation is shown at page position y (the viewport centre). names has one entry per section.
// Inside a blend window `progress` runs 0 to 1; the points morph in the middle of it (20% to 80%).
// `index` is the section the shape comes from and `nextIndex` the one it goes to.
export function blendAt(y, bounds, halves, names, out = {}) {
  const n = names.length;
  out.progress = 0;
  if (!n) { out.formation = out.next = "network"; out.blend = 0; out.index = out.nextIndex = 0; return out; }
  for (let k = 0; k < bounds.length; k += 1) {
    const lo = bounds[k] - halves[k], hi = bounds[k] + halves[k];
    if (y < lo) { out.formation = out.next = names[k]; out.blend = 0; out.index = out.nextIndex = k; return out; }
    if (y < hi) {
      const p = (y - lo) / (hi - lo);
      out.formation = names[k]; out.next = names[k + 1]; out.index = k; out.nextIndex = k + 1;
      out.progress = p;
      out.blend = smoothstep((p - 0.2) / 0.6);
      return out;
    }
  }
  out.formation = out.next = names[n - 1];
  out.blend = 0;
  out.index = out.nextIndex = n - 1;
  return out;
}

// Lines: the old shape's fade out in the first third of the blend window, the new shape's fade in over the last third.
export const oldLines = (p) => 1 - smoothstep(p / 0.35);
export const newLines = (p) => smoothstep((p - 0.65) / 0.35);

// Chapters: runs of consecutive sections with the same formation. Returns { runs: [{ name, first, last }], of: [run per section] }.
export function chapterRuns(names) {
  const runs = [], of = [];
  names.forEach((name, i) => {
    if (!runs.length || runs[runs.length - 1].name !== name) runs.push({ name, first: i, last: i });
    runs[runs.length - 1].last = i;
    of.push(runs.length - 1);
  });
  return { runs, of };
}

// Fit a formation to the viewport: the camera keeps the view direction of the formation's pose and backs off until the
// box (lo, hi) fills about 85% of the width or 75% of the height, centred on the box. Wide formations are
// also stretched along x (up to their limit) so that they use the width too.
// Writes [x, y, z, lookX, lookY, lookZ, stretch].
const FIT_TAN = Math.tan((52 * Math.PI) / 360);
export const STRETCH = { network: 1, layers: 1.6, rings: 1, clusters: 1.4, constellation: 1.6, settle: 2.5 };
export function fitFormation(name, lo, hi, aspect, out = new Float32Array(7)) {
  const P = POSE[name];
  let ux = P[0] - P[3], uy = P[1] - P[4], uz = P[2] - P[5];
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul; uy /= ul; uz /= ul;
  let rx = uz, rz = -ux;
  const rl = Math.hypot(rx, rz);
  if (rl < 1e-6) { rx = 1; rz = 0; } else { rx /= rl; rz /= rl; }
  const vx = rz * uy, vy = -rz * ux + rx * uz, vz = -rx * uy;
  const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, cz = (lo[2] + hi[2]) / 2;
  // Distance needed for the width and for the height when the box is stretched by sx along x.
  const need = (sx, which) => {
    let d = 3;
    for (let c = 0; c < 8; c += 1) {
      const x = ((c & 1 ? hi[0] : lo[0]) - cx) * sx, y = (c & 2 ? hi[1] : lo[1]) - cy, z = (c & 4 ? hi[2] : lo[2]) - cz;
      const s = x * ux + y * uy + z * uz;
      d = Math.max(d, which ? s + Math.abs(x * rx + z * rz) / (FIT_TAN * aspect * 0.85) : s + Math.abs(x * vx + y * vy + z * vz) / (FIT_TAN * 0.75));
    }
    return d;
  };
  const target = need(1, 0);
  let sx = 1;
  if (STRETCH[name] > 1 && need(1, 1) < target) {
    let low = 1, high = STRETCH[name];
    for (let k = 0; k < 14; k += 1) {
      const mid = (low + high) / 2;
      if (need(mid, 1) <= target && need(mid, 0) <= target * 1.001) low = mid; else high = mid;
    }
    sx = low;
  }
  const d = Math.max(need(sx, 0), need(sx, 1));
  out[0] = cx * sx + ux * d; out[1] = cy + uy * d; out[2] = cz + uz * d;
  out[3] = cx * sx; out[4] = cy; out[5] = cz;
  out[6] = sx;
  return out;
}

// Camera poses, [x, y, z, lookX, lookY, lookZ]. Each formation gets a view that reads at a glance.
export const POSE = {
  network: [0, 0, 9, 0, 0, 0],
  layers: [0, 4.4, 9.5, 0, -0.3, 0],
  rings: [14, 1.4, 2, 0, 0, -9],
  clusters: [0, 0.8, 11, 0, 0, 0],
  constellation: [0, 0, 10.5, 0, 0, 0],
  settle: [0, 1.4, 9, 0, -2.4, 0],
};

// Bold level, rings chapter: three-quarter view for the first 35% of the chapter, then the camera swings
// onto the axis and flies through the six hoops (35% to 95%). `start` is the three-quarter pose (default POSE.rings;
// the page passes the pose fitted to the viewport). Writes the pose into out.
export function ringsFlight(progress, out = [0, 0, 0, 0, 0, 0], start = POSE.rings) {
  const q = Math.min(1, Math.max(0, (progress - 0.35) / 0.6));
  const s = smoothstep(q / 0.2);
  // Forward all the way: a gentle move while swinging onto the axis, then through the hoops to just past the last.
  const z0 = start[2];
  const axisZ = q < 0.2 ? z0 - 10 * q : z0 - 2 + (-21 - (z0 - 2)) * ((q - 0.2) / 0.8);
  out[0] = start[0] * (1 - s);
  out[1] = start[1] * (1 - s);
  out[2] = z0 + (axisZ - z0) * s;
  out[3] = start[3] * (1 - s);
  out[4] = start[4] * (1 - s);
  out[5] = start[5] + (axisZ - 9 - start[5]) * s;
  return out;
}

// Level: the URL first, then the stored choice, then the default. Small or touch screens always get calm.
export function resolveLevel(search, stored, fallback = DEFAULT_LEVEL, small = false) {
  if (small) return "calm";
  let asked = null;
  try { asked = new URLSearchParams(search || "").get("bg"); } catch (error) { asked = null; }
  for (const value of [asked, stored, fallback]) if (LEVELS.includes(value)) return value;
  return "medium";
}

// Fade of the first-screen look as the page scrolls, as net3d.js did it (`dark` is 0 here; kept for a steady mix).
export function canvasOpacity(scrolled, shift, dark) {
  const s = scrolled < 0 ? 0 : scrolled > 1 ? 1 : scrolled;
  const today = Math.max(1 - s * 0.7, shift * 0.95);
  return Number((today + (1 - today) * dark).toFixed(3));
}

export async function start(hero, onReady) {
  if (typeof window === "undefined") return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduce.matches) return;
  let renderer = null, canvas = null, railBox = null, switchBox = null;
  const tiltCleanups = [];
  const main = document.querySelector("main");
  try {
    const THREE = await import("./vendor/three.module.min.js");
    const store = {
      get() { try { return window.localStorage.getItem("bg-level"); } catch (error) { return null; } },
      set(value) { try { window.localStorage.setItem("bg-level", value); } catch (error) { /* private mode: keep the choice for this visit only */ } },
    };
    const small = () => window.innerWidth < 700 || window.matchMedia("(pointer: coarse)").matches;
    let requested = resolveLevel(window.location.search, store.get(), DEFAULT_LEVEL, false);
    let level = small() ? "calm" : requested;

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    const pixelRatio = () => Math.min(window.devicePixelRatio || 1, small() ? 1.5 : 2);
    renderer.setPixelRatio(pixelRatio());
    canvas = renderer.domElement;
    canvas.className = "net3d";
    canvas.setAttribute("aria-hidden", "true");
    document.body.prepend(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 100);
    camera.position.set(0, 0, CAM_REST);

    // Formations, built once. The project cards counted now give the number of constellation nodes.
    const nodeCount = Math.max(3, Math.min(NODE_MAX, document.querySelectorAll("#projects article").length || 8));
    const forms = FORMATIONS.map((name) => generate(name, COUNT, { nodes: nodeCount }));
    const positions = new Float32Array(forms[0]);
    const pointGeometry = new THREE.BufferGeometry();
    const positionAttr = new THREE.BufferAttribute(positions, 3);
    positionAttr.setUsage(THREE.DynamicDrawUsage);
    pointGeometry.setAttribute("position", positionAttr);

    const dot = document.createElement("canvas");
    dot.width = dot.height = 32;
    const g = dot.getContext("2d");
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.45, "rgba(255,255,255,.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    const sprite = new THREE.CanvasTexture(dot);
    const pointMaterial = new THREE.PointsMaterial({
      color: COLOURS.green, size: POINT_SIZE, map: sprite, transparent: true, opacity: 0.48, depthWrite: false,
    });
    const cloud = new THREE.Group();
    const points = new THREE.Points(pointGeometry, pointMaterial);
    points.frustumCulled = false;
    cloud.add(points);

    // Brighter nodes for the constellation: the first points, drawn again larger.
    const nodeArray = new Float32Array(NODE_MAX * 3);
    const nodeGeometry = new THREE.BufferGeometry();
    const nodeAttr = new THREE.BufferAttribute(nodeArray, 3);
    nodeAttr.setUsage(THREE.DynamicDrawUsage);
    nodeGeometry.setAttribute("position", nodeAttr);
    nodeGeometry.setDrawRange(0, nodeCount);
    const nodeMaterial = new THREE.PointsMaterial({ color: COLOURS.green, size: POINT_SIZE * 2.6, map: sprite, transparent: true, opacity: 0, depthWrite: false });
    const nodePoints = new THREE.Points(nodeGeometry, nodeMaterial);
    nodePoints.frustumCulled = false;
    nodePoints.visible = false;
    cloud.add(nodePoints);

    // Line sets per formation. `hero` is the opacity on the first screen (the network only); `steady` the strength from there on.
    const lineKit = FORMATIONS.map((name, f) => {
      const pairs = linePairs(name, forms[f], COUNT, nodeCount);
      const fixed = outlineVertices(name);
      const sets = [];
      const add = (idx, verts, hero, steady, warm) => {
        const array = verts ? Float32Array.from(verts) : new Float32Array(idx.length * 3);
        const attr = new THREE.BufferAttribute(array, 3);
        attr.setUsage(THREE.DynamicDrawUsage);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", attr);
        const material = new THREE.LineBasicMaterial({ color: warm ? COLOURS.warm : COLOURS.green, transparent: true, opacity: 0, depthWrite: false });
        const mesh = new THREE.LineSegments(geometry, material);
        mesh.frustumCulled = false;
        mesh.visible = false;
        cloud.add(mesh);
        sets.push({ idx, attr, material, mesh, hero, steady, fixed: !!verts, version: -1 });
      };
      const isNet = name === "network";
      if (pairs.green.length) add(pairs.green, null, isNet ? 0.11 : LINE_STEADY, LINE_STEADY, false);
      if (pairs.warm.length) add(pairs.warm, null, isNet ? 0.3 : LINE_WARM, LINE_WARM, true);
      if (fixed.length) add(null, fixed, LINE_STEADY, LINE_STEADY, false);
      return sets;
    });
    scene.add(cloud);

    // Layout, cached: section tops, blend windows, chapters, rail targets. Recomputed on resize, on size changes of
    // main, and after fonts and images load. It only reads the page; nothing is inserted into it.
    let mapped = ["network"], bounds = [], halves = [], chapters = { runs: [{ name: "network", first: 0, last: 0 }], of: [0] };
    let chapterStart = [0], chapterEnd = [1], heroHeight = 1, railItems = [];
    const layout = () => {
      const sections = main ? [...main.children].filter((el) => el.tagName === "SECTION" && el.getClientRects().length) : [];
      const scrollTop = window.scrollY;
      const tops = sections.length ? sections.map((el) => el.getBoundingClientRect().top + scrollTop) : [0];
      mapped = [];
      let last = "network";
      sections.forEach((el) => { last = formationFor(el.id, [...el.classList]) || last; mapped.push(last); });
      if (!mapped.length) mapped = ["network"];
      const total = Math.max(document.documentElement.scrollHeight, tops[tops.length - 1] + 1);
      const made = makeBounds(tops, total, window.innerHeight * 0.3);
      bounds = made.bounds;
      halves = made.halves;
      chapters = chapterRuns(mapped);
      chapterStart = chapters.runs.map((run) => (run.first === 0 ? 0 : tops[run.first]));
      chapterEnd = chapters.runs.map((run) => (run.last + 1 < tops.length ? tops[run.last + 1] : total));
      heroHeight = Math.max(1, hero ? hero.offsetHeight : 1);
      railItems.forEach((c) => { c.top = c.el.getClientRects().length ? c.el.getBoundingClientRect().top + scrollTop : -1; });
      fitAll(window.innerWidth / Math.max(1, window.innerHeight));
      wake();
    };

    const resize = () => {
      renderer.setPixelRatio(pixelRatio());
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      camera.updateProjectionMatrix();
      applyLevel();
      layout();
    };

    // Bold level: the chapter rail at the right edge, text copied from the nav links.
    const buildRail = () => {
      if (railBox) return;
      const links = [...document.querySelectorAll(".mast nav a")].filter((a) => /^#./.test(a.getAttribute("href") || ""));
      railItems = [];
      railBox = document.createElement("div");
      railBox.className = "bg-rail";
      railBox.setAttribute("aria-hidden", "true");
      links.forEach((a) => {
        const el = document.getElementById(a.getAttribute("href").slice(1));
        if (!el) return;
        const node = document.createElement("span");
        node.textContent = (a.textContent || "").replace(/\s+/g, " ").trim();
        railBox.append(node);
        railItems.push({ el, node, top: -1, on: false });
      });
      document.body.append(railBox);
    };
    const dropRail = () => { if (railBox) { railBox.remove(); railBox = null; railItems = []; } };
    const markChapter = (probe) => {
      let best = -1;
      railItems.forEach((c, i) => { if (c.top >= 0 && c.top <= probe && (best < 0 || c.top > railItems[best].top)) best = i; });
      railItems.forEach((c, i) => { const on = i === best; if (on !== c.on) { c.on = on; c.node.classList.toggle("on", on); } });
    };

    // Bold level: project cards tilt a little in depth under a fine pointer.
    const MOST = 4;
    const tiltOn = () => {
      if (tiltCleanups.length || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
      document.querySelectorAll("#projects article").forEach((card) => {
        const move = (event) => {
          const box = card.getBoundingClientRect();
          const x = (event.clientX - box.left) / box.width - 0.5;
          const y = (event.clientY - box.top) / box.height - 0.5;
          card.style.transition = "transform 160ms cubic-bezier(.23,1,.32,1)";
          card.style.transform = "perspective(900px) rotateX(" + (-y * MOST * 2).toFixed(2) + "deg) rotateY(" + (x * MOST * 2).toFixed(2) + "deg)";
        };
        const leave = () => {
          card.style.transition = "transform 420ms cubic-bezier(.23,1,.32,1)";
          card.style.transform = "";
        };
        card.addEventListener("pointermove", move);
        card.addEventListener("pointerleave", leave);
        tiltCleanups.push(() => {
          card.removeEventListener("pointermove", move);
          card.removeEventListener("pointerleave", leave);
          card.style.transform = "";
          card.style.transition = "";
        });
      });
    };
    const tiltOff = () => { while (tiltCleanups.length) tiltCleanups.pop()(); };

    // The class that switches on the frosted cards and the text halo: only while the 3D runs (not calm).
    const applyLevel = () => {
      level = small() ? "calm" : requested;
      document.body.classList.toggle("bg3d-on", level !== "calm");
      if (level === "bold") { buildRail(); tiltOn(); } else { dropRail(); tiltOff(); }
      if (switchBox) switchBox.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.level === requested)));
      if (railBox) layout();
      wake();
    };

    // Preview switch, only with ?preview=1.
    if (new URLSearchParams(window.location.search).get("preview") === "1") {
      switchBox = document.createElement("div");
      switchBox.className = "bg-switch";
      [["calm", "Calm"], ["medium", "Medium"], ["bold", "Bold"]].forEach(([value, label]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.level = value;
        button.textContent = label;
        button.addEventListener("click", () => { requested = value; store.set(value); applyLevel(); });
        switchBox.append(button);
      });
      document.body.append(switchBox);
    }

    // Colours and scratch values, made once.
    const cHero = new THREE.Color(COLOURS.green), cGlow = new THREE.Color(COLOURS.glow), cWarm = new THREE.Color(COLOURS.warm);
    const cPoint = new THREE.Color();
    const at = {}, poseA = [0, 0, 0, 0, 0, 0], poseB = [0, 0, 0, 0, 0, 0], pose = [0, 0, 0, 0, 0, 0];
    const mix = (a, b, t) => a + (b - a) * t;
    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

    let aimX = 0, aimY = 0, tiltX = 0, tiltY = 0, frame = 0, running = false;
    let lastDraw = 0, lastMove = performance.now(), shapeKey = "", shapeVersion = 0;
    let lastFrameAt = 0, worstFrame = 0, worstUpdate = 0;
    const began = performance.now();

    // Positions for a pair of formations; reused until the pair or the blend changes.
    const setShape = (fa, fb, b) => {
      const key = fa + ":" + fb + ":" + b.toFixed(4);
      if (key === shapeKey) return;
      shapeKey = key;
      shapeVersion += 1;
      morph(forms[fa], forms[fb], b, positions);
      positionAttr.needsUpdate = true;
      for (let i = 0; i < nodeCount * 3; i += 1) nodeArray[i] = positions[i];
      nodeAttr.needsUpdate = true;
    };
    // Line sets of the two formations in play: the old shape's fade out (wOld), the new one's fade in (wNew).
    // Calm keeps the first-screen strength; otherwise the strength moves from the first-screen look to the steady one.
    const setLines = (fa, fb, wOld, wNew, calm, scrolled, fade) => {
      for (let f = 0; f < FORMATIONS.length; f += 1) {
        const w = fa === fb ? (f === fa ? 1 : 0) : (f === fa ? wOld : 0) + (f === fb ? wNew : 0);
        const strength = w * LOOK[FORMATIONS[f]].line;
        const sets = lineKit[f];
        for (let s = 0; s < sets.length; s += 1) {
          const set = sets[s];
          const show = strength > 0.01 && (calm ? f === 0 : true);
          set.mesh.visible = show;
          if (!show) continue;
          set.material.opacity = Math.min(1, strength * (calm ? set.hero : mix(set.hero * fade, set.steady, scrolled)));
          if (!set.fixed && set.version !== shapeVersion) {
            const out = set.attr.array, idx = set.idx;
            for (let p = 0; p < idx.length; p += 1) {
              const from = idx[p] * 3, to = p * 3;
              out[to] = positions[from]; out[to + 1] = positions[from + 1]; out[to + 2] = positions[from + 2];
            }
            set.attr.needsUpdate = true;
            set.version = shapeVersion;
          }
        }
      }
    };

    // Framing: each formation fitted to the viewport, computed at layout time from boxes made once.
    const boxes = FORMATIONS.map((name, f) => {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      const take = (arr, n) => { for (let i = 0; i < n; i += 1) for (let a = 0; a < 3; a += 1) { lo[a] = Math.min(lo[a], arr[i * 3 + a]); hi[a] = Math.max(hi[a], arr[i * 3 + a]); } };
      take(forms[f], COUNT);
      const outline = outlineVertices(name);
      take(outline, outline.length / 3);
      return { lo, hi };
    });
    const fitPose = FORMATIONS.map(() => new Float32Array(7));
    const fitAll = (aspect) => FORMATIONS.forEach((name, f) => {
      if (name === "network") { fitPose[f].set([...POSE.network, 1]); return; } // the first screen keeps today's framing
      fitFormation(name, boxes[f].lo, boxes[f].hi, aspect, fitPose[f]);
    });

    // Camera pose for a chapter at progress cp (0 to 1 through the chapter). Bold: the rings chapter is a journey
    // through the hoops; other chapters a slow push-in and a small turn. Medium and calm hold the fitted pose.
    const poseFor = (f, cp, out) => {
      const base = fitPose[f];
      for (let i = 0; i < 6; i += 1) out[i] = base[i];
      if (level !== "bold") return;
      if (FORMATIONS[f] === "rings") ringsFlight(cp, out, base);
      else if (f !== 0) { out[2] -= 1.2 * cp; out[3] += (cp - 0.5) * 0.8; }
    };
    const chapterProgress = (index, centre) => {
      const c = chapters.of[index] || 0;
      return clamp((centre - chapterStart[c]) / Math.max(1, chapterEnd[c] - chapterStart[c]), 0, 1);
    };

    // One frame: only interpolation, opacities and drawing happen here; everything else was built at start-up.
    const update = (now) => {
      const t = (now - began) / 1000;
      const vh = window.innerHeight;
      const y = window.scrollY;
      const calm = level === "calm";
      const scrolled = Math.min(1, y / heroHeight);
      const shift = window.storyShift || 0;
      const centre = y + vh / 2;
      tiltX += (aimY - tiltX) * 0.05;
      tiltY += (aimX - tiltY) * 0.05;
      const fade = canvasOpacity(scrolled, shift, 0);

      if (calm) { at.formation = at.next = "network"; at.blend = 0; at.progress = 0; at.index = at.nextIndex = 0; }
      else blendAt(centre, bounds, halves, mapped, at);
      const fa = FORMATIONS.indexOf(at.formation), fb = FORMATIONS.indexOf(at.next), b = at.blend, p = at.progress;
      const lookA = LOOK[at.formation], lookB = LOOK[at.next];
      setShape(fa, fb, b);
      setLines(fa, fb, fa === fb ? 1 : oldLines(p), fa === fb ? 0 : newLines(p), calm, scrolled, fade);

      // Points: the first screen as today, then a steady strength in the site's green.
      const glow = shift * (calm ? 1 : 0.6);
      cPoint.copy(cHero).lerp(cGlow, glow);
      pointMaterial.color.copy(cPoint);
      pointMaterial.opacity = calm ? 0.48 + shift * 0.4
        : Math.min(1, mix((0.48 + shift * 0.4) * fade, POINT_STEADY, scrolled) * mix(lookA.point, lookB.point, b));
      pointMaterial.size = POINT_SIZE;
      const wNodes = calm ? 0 : (fa === 4 ? 1 - b : 0) + (fb === 4 ? b : 0);
      nodePoints.visible = wNodes > 0.01;
      nodeMaterial.opacity = Math.min(1, 0.85 * wNodes);
      nodeMaterial.color.copy(cPoint);

      // Cloud motion and camera.
      const spin = mix(lookA.spin, lookB.spin, b), sway = mix(lookA.sway, lookB.sway, b);
      const turn = t * 0.045;
      const bold = level === "bold";
      const inRings = bold && fa === 2 && fb === 2;
      const tiltGain = calm || (fa === 0 && fb === 0) ? 1 : inRings ? 0.1 : 0.3;
      cloud.rotation.y = spin * (turn - Math.PI * 2 * Math.round(turn / (Math.PI * 2))) + sway * Math.sin(t * 0.1) + tiltY * tiltGain;
      cloud.rotation.x = Math.sin(t * 0.12) * 0.08 * (spin + (1 - spin) * 0.5) + tiltX * tiltGain;
      if (calm) {
        cloud.scale.x = 1;
        camera.position.set(0, 0, CAM_REST + scrolled * 3 - shift * 4.5);
        camera.lookAt(0, 0, camera.position.z - CAM_REST);
      } else {
        poseFor(fa, chapterProgress(at.index, centre), poseA);
        poseFor(fb, chapterProgress(at.nextIndex, centre), poseB);
        for (let i = 0; i < 6; i += 1) pose[i] = mix(poseA[i], poseB[i], b);
        cloud.scale.x = mix(fitPose[fa][6], fitPose[fb][6], b);
        pose[2] += 3 * scrolled * ((fa === 0 ? 1 - b : 0) + (fb === 0 ? b : 0));
        const drift = bold ? 1.2 : 1, still = inRings ? 0.15 : 1;
        const dx = Math.sin(t * 0.07) * 0.5 * drift * still, dy = Math.cos(t * 0.053) * 0.3 * drift * still;
        camera.position.set(pose[0] + dx, pose[1] + dy, pose[2]);
        camera.lookAt(pose[3], pose[4], pose[5]);
      }
      canvas.style.opacity = calm ? String(fade) : "1";
      renderer.render(scene, camera);
      if (railBox) markChapter(y + vh * 0.4);
      return scrolled;
    };

    const render = (now) => {
      if (!running) return;
      if (lastFrameAt && now - lastFrameAt < 1500) worstFrame = Math.max(worstFrame, now - lastFrameAt);
      lastFrameAt = now;
      // Full rate while the page moves, half rate when only the cloud drifts.
      if (now - lastDraw < (now - lastMove < 300 ? 8 : 32)) { frame = requestAnimationFrame(render); return; }
      lastDraw = now;
      const started = performance.now();
      const scrolled = update(now);
      worstUpdate = Math.max(worstUpdate, performance.now() - started);
      if (scrolled >= 1 && now - lastMove > 4000) { running = false; return; }
      frame = requestAnimationFrame(render);
    };
    function play() { if (!running && !document.hidden) { running = true; frame = requestAnimationFrame(render); } }
    function wake() { lastMove = performance.now(); play(); }
    const pause = () => { running = false; cancelAnimationFrame(frame); };
    document.addEventListener("visibilitychange", () => (document.hidden ? pause() : play()));
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("pointermove", (event) => {
      aimX = (event.clientX / window.innerWidth - 0.5) * 0.5;
      aimY = (event.clientY / window.innerHeight - 0.5) * 0.3;
      wake();
    }, { passive: true });
    let resizeTimer = 0, layoutTimer = 0;
    window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 150); });
    const relayout = () => { clearTimeout(layoutTimer); layoutTimer = setTimeout(layout, 120); };
    window.addEventListener("load", relayout);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout).catch(() => {});
    if (window.ResizeObserver && main) new ResizeObserver(relayout).observe(main);

    // Debug hook.
    window.__bg3d = {
      get level() { return level; },
      formationAt(scrollY) {
        if (level === "calm") return "network";
        const out = blendAt(scrollY + window.innerHeight / 2, bounds, halves, mapped, {});
        return out.blend < 0.5 ? out.formation : out.next;
      },
      state() {
        const out = level === "calm" ? { formation: "network", next: "network", blend: 0 } : blendAt(window.scrollY + window.innerHeight / 2, bounds, halves, mapped, {});
        const result = {
          level, formation: out.formation, next: out.next, blend: out.blend, running, points: COUNT,
          worstFrameMs: Math.round(worstFrame * 10) / 10, worstUpdateMs: Math.round(worstUpdate * 10) / 10,
        };
        worstFrame = 0;
        worstUpdate = 0;
        return result;
      },
    };

    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.updateProjectionMatrix();
    applyLevel();
    layout();
    // Warm-up: draw everything once into a 1 px corner so shaders are compiled and buffers uploaded before scrolling.
    {
      const shown = [];
      lineKit.forEach((sets) => sets.forEach((set) => { shown.push(set.mesh); set.mesh.visible = true; set.material.opacity = 0.001; }));
      nodePoints.visible = true;
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, 1, 1);
      renderer.render(scene, camera);
      renderer.setScissorTest(false);
      shown.forEach((mesh) => { mesh.visible = false; });
      nodePoints.visible = false;
    }
    update(performance.now());
    play();
    requestAnimationFrame(() => { onReady(); });
  } catch (error) {
    // Any failure leaves the page as it is today: remove what was added and keep the 2D network.
    tiltCleanups.forEach((undo) => undo());
    document.body.classList.remove("bg3d-on");
    if (railBox) railBox.remove();
    if (switchBox) switchBox.remove();
    if (canvas) canvas.remove();
    if (renderer) { try { renderer.dispose(); } catch (disposeError) { /* nothing to free */ } }
    try { delete window.__bg3d; } catch (deleteError) { /* nothing set */ }
  }
}
