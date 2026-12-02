// Scroll-driven 3D background. It took over from the earlier module net3d.js, which drew the network behind the first screen only.
// A fixed stage sits behind the page. The first screen shows the light network on paper, as before. After the hero the
// sections are opaque, and the stage shows only through empty full-width windows placed between chapters, where the
// points morph from one formation to the next as each window scrolls past. Text never sits on the stage.
// Loaded only after the page has drawn, only where WebGL works, and never when the visitor asks for reduced motion.
// Library: three.js r165 (MIT), vendored in vendor/ so nothing is fetched from another site.
// The pure parts (formations, window plan, blend, level choice) touch neither window nor document at import time,
// so Node can test them.

export const DEFAULT_LEVEL = "bold";
export const LEVELS = ["calm", "medium", "bold"];
export const COUNT = 420;
export const FORMATIONS = ["network", "layers", "rings", "clusters", "constellation", "settle"];

// Window height by level, in viewport heights. Calm has no windows.
export const WINDOW_VH = { calm: 0, medium: 42, bold: 78 };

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

// Windows: one before each section whose formation differs from the one before it. Calm has none.
// names = formation of each top-level section in page order. Returns [{ index, from, to }].
export function planWindows(names, level) {
  const plan = [];
  if (!WINDOW_VH[level]) return plan;
  for (let i = 1; i < names.length; i += 1) if (names[i] !== names[i - 1]) plan.push({ index: i, from: names[i - 1], to: names[i] });
  return plan;
}

// Which formation the stage shows at page position y. A window with top, height, from, to goes from `from` to `to`
// as it scrolls through the viewport: progress 0 when its top reaches the bottom of the viewport, 1 when its bottom
// leaves the top. Between windows the formation is fixed. `span` (default 1) lets the morph finish early in the window.
export function windowBlend(y, vh, wins, first = "network", out = {}) {
  let current = first;
  out.progress = 0;
  out.window = -1;
  for (let k = 0; k < wins.length; k += 1) {
    const w = wins[k];
    const p = (y + vh - w.top) / (vh + w.height);
    if (p <= 0) break;
    if (p < 1) {
      out.formation = current; out.next = w.to; out.progress = p; out.window = k;
      out.blend = smoothstep(p / (w.span || 1));
      return out;
    }
    current = w.to;
  }
  out.formation = out.next = current;
  out.blend = 0;
  return out;
}

// Fit a formation to a window: the camera keeps the view direction of the formation's pose and backs off until the
// box (lo, hi) fills about 85% of the window width or 80% of its height, centred on the box. Wide formations are
// also stretched along x (up to their limit) so that in a short wide window they use the width too.
// Writes [x, y, z, lookX, lookY, lookZ, stretch].
const FIT_TAN = Math.tan((52 * Math.PI) / 360);
export const STRETCH = { network: 1, layers: 3, rings: 1, clusters: 2.2, constellation: 3, settle: 3 };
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
      d = Math.max(d, which ? s + Math.abs(x * rx + z * rz) / (FIT_TAN * aspect * 0.85) : s + Math.abs(x * vx + y * vy + z * vz) / (FIT_TAN * 0.8));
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

// One window on its own: it always shows the morph into its own chapter, driven by its own progress.
export function windowOne(y, vh, w, out = {}) {
  const p = Math.min(1, Math.max(0, (y + vh - w.top) / (vh + w.height)));
  out.formation = w.from; out.next = w.to; out.progress = p; out.window = 1;
  out.blend = smoothstep(p / (w.span || 1));
  return out;
}

// Camera poses, [x, y, z, lookX, lookY, lookZ]. Seen through a window, each formation gets a view that reads at a glance.
export const POSE = {
  network: [0, 0, 9, 0, 0, 0],
  layers: [0, 4.4, 9.5, 0, -0.3, 0],
  rings: [14, 1.4, 2, 0, 0, -9],
  clusters: [0, 0.8, 11, 0, 0, 0],
  constellation: [0, 0, 10.5, 0, 0, 0],
  settle: [0, 1.4, 9, 0, -2.4, 0],
};

// Bold level, window before the rings: three-quarter view for the first 35% of the window, then the camera swings
// onto the axis and flies through the six hoops (35% to 95%). `start` is the three-quarter pose (default POSE.rings;
// the page passes the pose fitted to the window). Writes the pose into out.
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

// Canvas opacity: as the earlier network module on the first screen; full once the stage is dark.
export function canvasOpacity(scrolled, shift, dark) {
  const s = scrolled < 0 ? 0 : scrolled > 1 ? 1 : scrolled;
  const today = Math.max(1 - s * 0.7, shift * 0.95);
  return Number((today + (1 - today) * dark).toFixed(3));
}

export async function start(hero, onReady) {
  if (typeof window === "undefined") return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduce.matches) return;
  let renderer = null, canvas = null, stage = null, railBox = null, switchBox = null;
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
    stage = document.createElement("div");
    stage.className = "bg-stage";
    stage.setAttribute("aria-hidden", "true");
    stage.append(canvas);
    document.body.prepend(stage);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 100);
    camera.position.set(0, 0, CAM_REST);

    // Formations. The project cards counted now give the number of constellation nodes.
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
      color: COLOURS.green, size: 0.085, map: sprite, transparent: true, opacity: 0.48, depthWrite: false,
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
    const nodeMaterial = new THREE.PointsMaterial({ color: COLOURS.mint, size: 0.2, map: sprite, transparent: true, opacity: 0, depthWrite: false });
    const nodePoints = new THREE.Points(nodeGeometry, nodeMaterial);
    nodePoints.frustumCulled = false;
    nodePoints.visible = false;
    cloud.add(nodePoints);

    // Line sets per formation. `hero` is the opacity on the first screen (the network only), `dark` on the dark stage.
    const DARK_LINES = { network: [0.3, 0.5], rings: [0.55, 0], clusters: [0.35, 0.5], constellation: [0.55, 0.55], layers: [0, 0], settle: [0, 0] };
    const lineKit = FORMATIONS.map((name, f) => {
      const pairs = linePairs(name, forms[f], COUNT, nodeCount);
      const fixed = outlineVertices(name);
      const sets = [];
      const add = (idx, verts, hero, dark, warm) => {
        const array = verts ? Float32Array.from(verts) : new Float32Array(idx.length * 3);
        const attr = new THREE.BufferAttribute(array, 3);
        attr.setUsage(THREE.DynamicDrawUsage);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", attr);
        const material = new THREE.LineBasicMaterial({ color: COLOURS.green, transparent: true, opacity: 0, depthWrite: false });
        const mesh = new THREE.LineSegments(geometry, material);
        mesh.frustumCulled = false;
        mesh.visible = false;
        cloud.add(mesh);
        sets.push({ idx, attr, material, mesh, hero, dark, warm, fixed: !!verts, version: -1 });
      };
      const dl = DARK_LINES[name];
      if (pairs.green.length) add(pairs.green, null, name === "network" ? 0.11 : 0, dl[0], false);
      if (pairs.warm.length) add(pairs.warm, null, name === "network" ? 0.3 : 0, dl[1], true);
      if (fixed.length) add(null, fixed, 0, 0.5, false);
      return sets;
    });
    scene.add(cloud);

    // Layout, cached: sections, windows, hero end, chapters. Recomputed on resize, on size changes of main,
    // and after fonts and images load.
    let sections = [], mapped = ["network"], wins = [], windowKey = "";
    let heroHeight = 1, heroEnd = 1, chapters = [];

    // Windows are inserted in one batch. The content under the visitor's eyes is held still by comparing the first
    // visible section before and after, and scrolling by the difference.
    const syncWindows = () => {
      const anchor = sections.find((el) => el.getBoundingClientRect().bottom > 0) || null;
      const before = anchor ? anchor.getBoundingClientRect().top : 0;
      const root = document.documentElement;
      root.style.overflowAnchor = "none";
      main.querySelectorAll(":scope > .bg-window").forEach((el) => el.remove());
      stage.querySelectorAll(".bg-band").forEach((el) => el.remove());
      wins = [];
      for (const step of planWindows(mapped, level)) {
        const el = document.createElement("div");
        el.className = "bg-window";
        el.setAttribute("aria-hidden", "true");
        el.style.height = WINDOW_VH[level] + "vh";
        if (sections[step.index].classList.contains("workflow")) el.dataset.edge = "tint";
        sections[step.index].before(el);
        const bandEl = document.createElement("div");
        bandEl.className = "bg-band";
        stage.insertBefore(bandEl, canvas);
        wins.push({ el, bandEl, top: 0, height: 0, lastTop: null, shown: false, from: step.from, to: step.to, span: level === "bold" && step.to === "rings" ? 0.2 : 0.4 });
      }
      if (!wins.length) root.style.overflowAnchor = "";
      if (anchor) {
        const delta = anchor.getBoundingClientRect().top - before;
        if (Math.abs(delta) > 0.5) window.scrollTo({ top: window.scrollY + delta, behavior: "instant" });
      }
    };

    const layout = () => {
      sections = main ? [...main.children].filter((el) => el.tagName === "SECTION" && el.getClientRects().length) : [];
      mapped = [];
      let last = "network";
      sections.forEach((el) => { last = formationFor(el.id, [...el.classList]) || last; mapped.push(last); });
      if (!mapped.length) mapped = ["network"];
      const key = level + "|" + mapped.join();
      if (main && key !== windowKey) { windowKey = key; syncWindows(); }
      // All reads first, then the writes.
      wins.forEach((w) => {
        const box = w.el.getBoundingClientRect();
        w.top = box.top + window.scrollY;
        w.height = box.height;
      });
      heroHeight = Math.max(1, hero ? hero.offsetHeight : 1);
      heroEnd = hero ? hero.getBoundingClientRect().bottom + window.scrollY : 1;
      chapters.forEach((c) => { c.top = c.el.getClientRects().length ? c.el.getBoundingClientRect().top + window.scrollY : -1; });
      wins.forEach((w) => { w.bandEl.style.height = w.height + "px"; w.lastTop = null; });
      fitAll(window.innerWidth / Math.max(1, wins.length ? wins[0].height : window.innerHeight * 0.42));
      setSplit();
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
      chapters = [];
      railBox = document.createElement("div");
      railBox.className = "bg-rail";
      railBox.setAttribute("aria-hidden", "true");
      links.forEach((a) => {
        const el = document.getElementById(a.getAttribute("href").slice(1));
        if (!el) return;
        const node = document.createElement("span");
        node.textContent = (a.textContent || "").replace(/\s+/g, " ").trim();
        railBox.append(node);
        chapters.push({ el, node, top: -1, on: false });
      });
      document.body.append(railBox);
    };
    const dropRail = () => { if (railBox) { railBox.remove(); railBox = null; chapters = []; } };
    const markChapter = (probe) => {
      let best = -1;
      chapters.forEach((c, i) => { if (c.top >= 0 && c.top <= probe && (best < 0 || c.top > chapters[best].top)) best = i; });
      chapters.forEach((c, i) => { const on = i === best; if (on !== c.on) { c.on = on; c.node.classList.toggle("on", on); } });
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

    const applyLevel = () => {
      level = small() ? "calm" : requested;
      if (level === "bold") { buildRail(); tiltOn(); } else { dropRail(); tiltOff(); }
      if (switchBox) switchBox.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.level === requested)));
      pageKey = null;
      shapeKey = "";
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
        button.addEventListener("click", () => { requested = value; store.set(value); applyLevel(); layout(); });
        switchBox.append(button);
      });
      document.body.append(switchBox);
    }

    // Colours and scratch values, made once.
    const cHero = new THREE.Color(COLOURS.green), cMint = new THREE.Color(COLOURS.mint), cGlow = new THREE.Color(COLOURS.glow);
    const cWarm = new THREE.Color(COLOURS.warm), cWarmPale = new THREE.Color(COLOURS.warmPale);
    const cPoint = new THREE.Color(), cLine = new THREE.Color();
    const winAt = {}, shapeAt = { formation: "network", next: "network", blend: 0 }, pose = [0, 0, 0, 0, 0, 0], flight = [0, 0, 0, 0, 0, 0];
    const mix = (a, b, t) => a + (b - a) * t;
    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

    let aimX = 0, aimY = 0, tiltX = 0, tiltY = 0, frame = 0, running = false;
    let lastDraw = 0, lastMove = performance.now(), shapeKey = "", shapeVersion = 0, pageKey = null;
    let lastFrameAt = 0, worstFrame = 0, worstUpdate = 0;
    const began = performance.now();

    // Y: bottom of the hero in viewport pixels; the hero pass draws above it. Everywhere else the stage is paper
    // except inside the windows, where a dark band sits and the window's own formation is drawn.
    const splitAt = (y) => (level === "calm" ? window.innerHeight : clamp(heroEnd - y, 0, window.innerHeight));
    const bandPool = Array.from({ length: 6 }, () => ({ w: null, top: 0, bottom: 0, full: 0 }));
    let bandCount = 0;
    const collectBands = (y) => {
      bandCount = 0;
      if (level === "calm") return;
      const vh = window.innerHeight;
      for (let k = 0; k < wins.length && bandCount < bandPool.length; k += 1) {
        const w = wins[k], top = w.top - y, bottom = top + w.height;
        if (bottom <= 0 || top >= vh) continue;
        const band = bandPool[bandCount];
        bandCount += 1;
        band.w = w;
        band.full = top;
        band.top = Math.max(0, top);
        band.bottom = Math.min(vh, bottom);
      }
    };
    // The dark bands move by transform only, so scrolling repaints nothing on the stage. Outside the bands the stage
    // shows the page colour (site.js tints the body near the twin card).
    const setSplit = () => {
      const y = window.scrollY;
      collectBands(y);
      const page = document.body.style.backgroundColor;
      if (page !== pageKey) { pageKey = page; stage.style.backgroundColor = level === "calm" ? "" : page || "#" + COLOURS.paper.toString(16); }
      const vh = window.innerHeight;
      for (let k = 0; k < wins.length; k += 1) {
        const w = wins[k], top = w.top - y;
        const show = top + w.height > 0 && top < vh;
        if (show) {
          const rounded = Math.round(top);
          if (rounded !== w.lastTop) { w.lastTop = rounded; w.bandEl.style.transform = "translate3d(0," + rounded + "px,0)"; }
          if (!w.shown) { w.shown = true; w.bandEl.style.visibility = "visible"; }
        } else if (w.shown) { w.shown = false; w.bandEl.style.visibility = "hidden"; }
      }
    };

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
    // Line sets of the two formations in play. The old shape's lines fade out (wOld), the new one's fade in (wNew).
    const setLines = (fa, fb, wOld, wNew, isDark, fade) => {
      for (let f = 0; f < FORMATIONS.length; f += 1) {
        const w = fa === fb ? (f === fa ? 1 : 0) : (f === fa ? wOld : 0) + (f === fb ? wNew : 0);
        const strength = w * LOOK[FORMATIONS[f]].line;
        const sets = lineKit[f];
        for (let s = 0; s < sets.length; s += 1) {
          const set = sets[s];
          const base = isDark ? set.dark : set.hero;
          const show = base > 0 && strength > 0.01;
          set.mesh.visible = show;
          if (!show) continue;
          set.material.opacity = Math.min(1, base * strength * (isDark ? 1 : fade));
          set.material.color.copy(set.warm ? (isDark ? cWarmPale : cWarm) : isDark ? cLine : cHero);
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

    // Fit every formation to a window: the camera keeps the view direction of its pose and backs off until the
    // formation's box fills about 85% of the window width or 80% of its height, centred on the window.
    const boxes = FORMATIONS.map((name, f) => {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      const take = (arr, n) => { for (let i = 0; i < n; i += 1) for (let a = 0; a < 3; a += 1) { lo[a] = Math.min(lo[a], arr[i * 3 + a]); hi[a] = Math.max(hi[a], arr[i * 3 + a]); } };
      take(forms[f], COUNT);
      const outline = outlineVertices(name);
      take(outline, outline.length / 3);
      return { lo, hi };
    });
    const fitPose = FORMATIONS.map(() => new Float32Array(7));
    const fitAll = (aspect) => FORMATIONS.forEach((name, f) => fitFormation(name, boxes[f].lo, boxes[f].hi, aspect, fitPose[f]));

    // One frame: the hero pass above Y (today's look), then one pass per visible window, each in its own scissor.
    // Only interpolation, opacities and drawing happen here; everything else was built at start-up.
    const update = (now) => {
      const t = (now - began) / 1000;
      const vh = window.innerHeight, vw = window.innerWidth;
      const y = window.scrollY;
      const scrolled = Math.min(1, y / heroHeight);
      const shift = window.storyShift || 0;
      const split = splitAt(y);
      setSplit();
      tiltX += (aimY - tiltX) * 0.05;
      tiltY += (aimX - tiltY) * 0.05;
      renderer.setScissorTest(false);
      renderer.clear();
      renderer.setScissorTest(level !== "calm");
      const fade = canvasOpacity(scrolled, shift, 0);

      if (split > 0) {
        // Hero pass: the network, light green on paper, exactly as the earlier network module drew it.
        setShape(0, 0, 0);
        setLines(0, 0, 1, 0, false, fade);
        cPoint.copy(cHero).lerp(cGlow, shift);
        pointMaterial.color.copy(cPoint);
        pointMaterial.opacity = (0.48 + shift * 0.4) * fade;
        pointMaterial.size = LOOK.network.size;
        pointMaterial.blending = THREE.NormalBlending;
        nodePoints.visible = false;
        const turn = t * 0.045;
        cloud.rotation.y = turn - Math.PI * 2 * Math.round(turn / (Math.PI * 2)) + tiltY;
        cloud.rotation.x = Math.sin(t * 0.12) * 0.08 + tiltX;
        cloud.scale.x = 1;
        camera.clearViewOffset();
        camera.aspect = vw / Math.max(1, vh);
        camera.updateProjectionMatrix();
        camera.position.set(0, 0, CAM_REST + scrolled * 3 - shift * 4.5);
        camera.lookAt(0, 0, camera.position.z - CAM_REST);
        renderer.setViewport(0, 0, vw, vh);
        if (level !== "calm") renderer.setScissor(0, vh - split, vw, split);
        renderer.render(scene, camera);
      }
      for (let k = 0; k < bandCount; k += 1) {
        // One pass per visible window: the morph into its own chapter, bright on the dark stage.
        const band = bandPool[k];
        windowOne(y, vh, band.w, winAt);
        const p = winAt.progress, b = winAt.blend;
        const fa = FORMATIONS.indexOf(winAt.formation), fb = FORMATIONS.indexOf(winAt.next);
        const lookA = LOOK[winAt.formation], lookB = LOOK[winAt.next];
        setShape(fa, fb, b);
        setLines(fa, fb, 1 - smoothstep(p / 0.2), smoothstep((p - 0.3) / 0.2), true, 1);
        cLine.copy(cMint).lerp(cWarmPale, mix(lookA.tone, lookB.tone, b));
        pointMaterial.color.copy(cLine);
        pointMaterial.opacity = Math.min(1, 0.9 * mix(lookA.point, lookB.point, b));
        pointMaterial.size = mix(lookA.size, lookB.size, b) * 1.6;
        pointMaterial.blending = THREE.AdditiveBlending;
        const wNodes = (fa === 4 ? 1 - b : 0) + (fb === 4 ? b : 0);
        nodePoints.visible = wNodes > 0.01;
        nodeMaterial.opacity = Math.min(1, 0.95 * wNodes);
        nodeMaterial.size = pointMaterial.size * 2.4;
        nodeMaterial.blending = THREE.AdditiveBlending;

        // Cloud motion and the camera for this window, fitted to the window rectangle.
        const bold = level === "bold";
        const rings = bold && winAt.next === "rings";
        const spin = mix(lookA.spin, lookB.spin, b), sway = mix(lookA.sway, lookB.sway, b);
        const tiltGain = rings ? 0.1 : 0.3;
        const turn = t * 0.045;
        cloud.rotation.y = spin * (turn - Math.PI * 2 * Math.round(turn / (Math.PI * 2))) + sway * Math.sin(t * 0.1) + tiltY * tiltGain;
        cloud.rotation.x = Math.sin(t * 0.12) * 0.08 * spin + tiltX * tiltGain;
        const A = fitPose[fa], B = fitPose[fb];
        for (let i = 0; i < 6; i += 1) pose[i] = mix(A[i], B[i], b);
        cloud.scale.x = mix(A[6], B[6], b);
        let calmDrift = 1;
        if (rings && p >= 0.35) { ringsFlight(p, flight, fitPose[fb]); for (let i = 0; i < 6; i += 1) pose[i] = flight[i]; calmDrift = 0.15; }
        else if (bold) { pose[2] -= 1.2 * p; pose[3] += (p - 0.5) * 0.8; }
        const drift = bold ? 1.3 : 1;
        const dx = Math.sin(t * 0.07) * 0.4 * drift * calmDrift, dy = Math.cos(t * 0.053) * 0.25 * drift * calmDrift;
        const fullH = Math.max(1, band.w.height), bandH = band.bottom - band.top;
        camera.aspect = vw / fullH;
        camera.setViewOffset(vw, fullH, 0, band.top - band.full, vw, bandH);
        camera.position.set(pose[0] + dx, pose[1] + dy, pose[2]);
        camera.lookAt(pose[3], pose[4], pose[5]);
        renderer.setViewport(0, vh - band.bottom, vw, bandH);
        renderer.setScissor(0, vh - band.bottom, vw, bandH);
        renderer.render(scene, camera);
        camera.clearViewOffset();
      }
      if (railBox) markChapter(y + vh * 0.4);
      return scrolled;
    };

    const render = (now) => {
      if (!running) return;
      // Full rate while the page moves, half rate when only the cloud drifts.
      if (lastFrameAt && now - lastFrameAt < 1500) worstFrame = Math.max(worstFrame, now - lastFrameAt);
      lastFrameAt = now;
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
    window.addEventListener("scroll", () => { setSplit(); wake(); }, { passive: true });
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
        const out = windowBlend(scrollY, window.innerHeight, wins, mapped[0], {});
        return out.blend < 0.5 ? out.formation : out.next;
      },
      state() {
        const y = window.scrollY;
        collectBands(y);
        const out = level === "calm" ? { formation: "network", next: "network", blend: 0, progress: 0 }
          : bandCount ? windowOne(y, window.innerHeight, bandPool[0].w, {}) : windowBlend(y, window.innerHeight, wins, mapped[0], {});
        const stageName = bandCount ? "window" : splitAt(y) > 0 ? "hero" : "paper";
        const result = {
          level, formation: out.formation, next: out.next, blend: out.blend,
          opacity: canvasOpacity(Math.min(1, y / heroHeight), window.storyShift || 0, 0),
          running, points: COUNT, windows: wins.length,
          stage: stageName, windowProgress: out.progress,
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
      const hidden = [];
      lineKit.forEach((sets) => sets.forEach((set) => { hidden.push(set.mesh); set.mesh.visible = true; set.material.opacity = 0.001; }));
      nodePoints.visible = true;
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, 1, 1);
      renderer.render(scene, camera);
      hidden.forEach((mesh) => { mesh.visible = false; });
      nodePoints.visible = false;
    }
    update(performance.now());
    play();
    requestAnimationFrame(() => { canvas.style.opacity = "1"; onReady(); });
  } catch (error) {
    // Any failure leaves the page as it is today: remove what was added and keep the 2D network.
    tiltCleanups.forEach((undo) => undo());
    if (main) main.querySelectorAll(":scope > .bg-window").forEach((el) => el.remove());
    document.documentElement.style.overflowAnchor = "";
    if (railBox) railBox.remove();
    if (switchBox) switchBox.remove();
    if (stage) stage.remove();
    else if (canvas) canvas.remove();
    if (renderer) { try { renderer.dispose(); } catch (disposeError) { /* nothing to free */ } }
    try { delete window.__bg3d; } catch (deleteError) { /* nothing set */ }
  }
}
