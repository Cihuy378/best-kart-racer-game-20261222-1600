// track.js — the Lantern Loop circuit: segment road, curves, hills,
// roadside festival dressing, item-box rows and the minimap outline.
//
// The road is a loop of short segments. Each segment knows its curve,
// its world height at both ends, which lanterns / stalls / banners stand
// beside it, and whether an item box floats over it.

import { easeIn, easeInOut, makeRng } from "./random.js";

export const SEGMENT_LENGTH = 200;
export const ROAD_WIDTH = 2100;
export const RUMBLE = 3;

const CURVE = { none: 0, easy: 2, medium: 4, hard: 6 };
const HILL = { none: 0, low: 24, medium: 46, high: 78 };

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { y: lastY(segments), z: n * SEGMENT_LENGTH }, camera: {}, screen: {} },
    p2: { world: { y, z: (n + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
    sprites: [],
    boxes: [],
    looped: false,
    fog: 0,
    clip: 0,
    color: Math.floor(n / RUMBLE) % 2,
  });
}

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addRoad(segments, enter, hold, leave, curve, y) {
  const startY = lastY(segments);
  const endY = startY + y * SEGMENT_LENGTH;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) {
    addSegment(segments, easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  }
  for (let n = 0; n < hold; n++) {
    addSegment(segments, curve, easeInOut(startY, endY, (enter + n) / total));
  }
  for (let n = 0; n < leave; n++) {
    addSegment(segments, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
}

function addStraight(segments, count = 25) {
  addRoad(segments, count, count, count, CURVE.none, HILL.none);
}
function addCurve(segments, count, curve, hill) {
  addRoad(segments, count, count, count, curve, hill);
}
function addHill(segments, count, hill) {
  addRoad(segments, count, count, count, CURVE.none, hill);
}
function addSCurves(segments) {
  addRoad(segments, 22, 22, 22, -CURVE.easy, HILL.none);
  addRoad(segments, 22, 22, 22, CURVE.medium, HILL.low);
  addRoad(segments, 22, 22, 22, CURVE.easy, -HILL.low);
  addRoad(segments, 22, 22, 22, -CURVE.medium, HILL.medium);
  addRoad(segments, 22, 22, 22, -CURVE.easy, -HILL.medium);
}

// A shortcut of packed festival earth cuts the big hairpin: driving the
// pale strip on the inside of that bend keeps full speed off the tarmac.
export const SHORTCUT = { fromSegment: 0, toSegment: 0, side: -1 };

export function buildTrack(seed = 1) {
  const segments = [];
  addStraight(segments, 28);                       // start / finish straight
  addCurve(segments, 32, CURVE.easy, HILL.low);    // lantern sweep right
  addHill(segments, 26, HILL.medium);              // festival rise
  addCurve(segments, 30, -CURVE.medium, -HILL.low);// downhill left
  addSCurves(segments);                            // the ribbon esses
  addCurve(segments, 36, CURVE.hard, HILL.none);   // hairpin (shortcut inside)
  addStraight(segments, 20);                       // market straight
  addCurve(segments, 28, -CURVE.easy, HILL.high);  // climb to the lookout
  addCurve(segments, 30, CURVE.medium, -HILL.high);// swooping descent
  addHill(segments, 22, -HILL.low);
  addCurve(segments, 26, -CURVE.hard, HILL.none);  // final kink
  addStraight(segments, 24);                       // run to the arch

  // Close the loop vertically so the last segment meets the first.
  const drop = lastY(segments);
  const tail = 40;
  for (let i = 0; i < tail; i++) {
    const seg = segments[segments.length - tail + i];
    if (seg) seg.p2.world.y -= drop * ((i + 1) / tail);
  }
  segments[segments.length - 1].p2.world.y = 0;

  dressRoadside(segments, seed);
  placeItemBoxes(segments);
  markShortcut(segments);
  return {
    segments,
    length: segments.length * SEGMENT_LENGTH,
    segmentAt(z) {
      const wrapped = ((z % this.length) + this.length) % this.length;
      return segments[Math.floor(wrapped / SEGMENT_LENGTH) % segments.length];
    },
  };
}

function markShortcut(segments) {
  // The hairpin is the hardest right curve; find its middle stretch.
  let best = 0;
  let bestScore = -1;
  for (let i = 0; i < segments.length; i++) {
    let score = 0;
    for (let j = 0; j < 30; j++) score += segments[(i + j) % segments.length].curve;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  SHORTCUT.fromSegment = best + 4;
  SHORTCUT.toSegment = best + 26;
  SHORTCUT.side = -1;
  for (let i = SHORTCUT.fromSegment; i <= SHORTCUT.toSegment; i++) {
    segments[i % segments.length].shortcut = true;
  }
}

const LANTERN_COLORS = ["#ffb347", "#ff6b81", "#4dd0c4", "#ffd93d", "#c39bff", "#7be495"];

function dressRoadside(segments, seed) {
  const rng = makeRng(seed * 7919 + 13);
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    // Lantern poles hug both edges, alternating festival colours.
    if (i % 4 === 0) {
      seg.sprites.push({ kind: "lantern", offset: -1.55, color: LANTERN_COLORS[(i / 4) % LANTERN_COLORS.length] });
      seg.sprites.push({ kind: "lantern", offset: 1.55, color: LANTERN_COLORS[(i / 4 + 3) % LANTERN_COLORS.length] });
    }
    if (i % 17 === 6) seg.sprites.push({ kind: "stall", offset: rng() < 0.5 ? -2.6 : 2.6, color: LANTERN_COLORS[Math.floor(rng() * 6)] });
    if (i % 23 === 11) seg.sprites.push({ kind: "tree", offset: (rng() < 0.5 ? -1 : 1) * (2.2 + rng() * 1.6), color: "#1e6f5c" });
    if (i % 31 === 15) seg.sprites.push({ kind: "banner", offset: 0, color: LANTERN_COLORS[Math.floor(rng() * 6)] });
    if (i % 13 === 4) seg.sprites.push({ kind: "cone", offset: rng() < 0.5 ? -1.18 : 1.18, color: "#ff8c42" });
  }
  // The start arch and its chequered line.
  segments[2].sprites.push({ kind: "arch", offset: 0, color: "#ffd93d" });
  segments[2].startLine = true;
  segments[3].startLine = true;
}

function placeItemBoxes(segments) {
  // Five rows of floating item boxes a lap: learn them, fight for them.
  const fractions = [0.10, 0.30, 0.50, 0.70, 0.88];
  for (const f of fractions) {
    const at = Math.floor(segments.length * f);
    for (const offset of [-0.55, 0, 0.55]) {
      segments[at].boxes.push({ offset, taken: 0 });
    }
  }
}

export function resetItemBoxes(track) {
  for (const seg of track.segments) for (const box of seg.boxes) box.taken = 0;
}

// A closed 2D outline of the circuit for the minimap, from curve sums.
export function minimapOutline(track) {
  const points = [];
  let heading = -Math.PI / 2;
  let x = 0;
  let y = 0;
  const step = 1;
  for (const seg of track.segments) {
    heading += seg.curve * 0.0016;
    x += Math.cos(heading) * step;
    y += Math.sin(heading) * step;
    points.push({ x, y });
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const scale = 1 / Math.max(maxX - minX, maxY - minY);
  return points.map((p) => ({
    x: (p.x - minX) * scale,
    y: (p.y - minY) * scale,
  }));
}
