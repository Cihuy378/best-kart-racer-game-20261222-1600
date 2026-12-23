// karts.js — the eight racers of the Lantern Loop: names, colours,
// personalities, and how the seven rivals drive when you are not looking.
//
// Rivals pick a racing line through each bend, wander a little so the
// pack feels alive, rubber-band gently so comebacks stay possible, and
// use their own items. A hit spins a kart exactly once, then it recovers.

import { clamp } from "./random.js";
import { SEGMENT_LENGTH } from "./track.js";

export const RACERS = [
  { name: "YOU",    body: "#ffcf3f", trim: "#e63946", helmet: "#e63946", skill: 1.00, aggression: 0.5 },
  { name: "MIRA",   body: "#4dd0c4", trim: "#14665e", helmet: "#ffd93d", skill: 0.985, aggression: 0.7 },
  { name: "TOBI",   body: "#ff6b81", trim: "#8e2438", helmet: "#ffffff", skill: 0.975, aggression: 0.9 },
  { name: "SANA",   body: "#c39bff", trim: "#5b3a9e", helmet: "#4dd0c4", skill: 0.965, aggression: 0.4 },
  { name: "RUE",    body: "#7be495", trim: "#1e6f5c", helmet: "#ff8c42", skill: 0.955, aggression: 0.6 },
  { name: "KOBO",   body: "#ff8c42", trim: "#9e4a12", helmet: "#2a9d8f", skill: 0.945, aggression: 0.8 },
  { name: "PIP",    body: "#6bb8ff", trim: "#1d4e89", helmet: "#ff6b81", skill: 0.935, aggression: 0.3 },
  { name: "NOA",    body: "#f4f1de", trim: "#e07a5f", helmet: "#3d405b", skill: 0.925, aggression: 0.5 },
];

export const MAX_SPEED = 11800;
export const KART_WIDTH = 0.42;

export function makeKart(index, gridSlot) {
  const racer = RACERS[index];
  return {
    index,
    name: racer.name,
    body: racer.body,
    trim: racer.trim,
    helmet: racer.helmet,
    skill: racer.skill,
    aggression: racer.aggression,
    isPlayer: index === 0,
    // Grid: two columns behind the arch, player starts last for drama.
    z: -gridSlot * SEGMENT_LENGTH * 5.5,
    offset: gridSlot % 2 === 0 ? -0.42 : 0.42,
    speed: 0,
    lap: 1,
    finished: false,
    finishTime: 0,
    spin: 0,          // seconds of spin-out left
    boost: 0,         // seconds of boost left
    shield: 0,        // seconds of lantern shield left
    driftCharge: 0,   // 0..1 while drifting
    item: null,
    itemTimer: 0,     // roulette countdown before the item lands
    wobble: index * 1.7,
    laneBias: (index % 3 - 1) * 0.35,
  };
}

export function totalDistance(kart, trackLength) {
  return (kart.lap - 1) * trackLength + kart.z;
}

export function standings(karts, trackLength) {
  return [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return totalDistance(b, trackLength) - totalDistance(a, trackLength);
  });
}

export function playerPlace(karts, trackLength) {
  const order = standings(karts, trackLength);
  return order.findIndex((k) => k.isPlayer) + 1;
}

// One rival's brain for a frame. `curve` is the bend it is driving into;
// `gapToPlayer` in world units drives the gentle rubber-band.
export function driveRival(kart, dt, curve, gapToPlayer, rng) {
  if (kart.finished) {
    kart.speed = Math.max(0, kart.speed - 4000 * dt);
    kart.z += kart.speed * dt;
    return;
  }
  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.speed = Math.max(0, kart.speed - 9000 * dt);
    kart.z += kart.speed * dt;
    return;
  }

  const rubber = clamp(gapToPlayer / 26000, -0.045, 0.055);
  let target = MAX_SPEED * (kart.skill + rubber);
  if (kart.boost > 0) {
    kart.boost -= dt;
    target = MAX_SPEED * 1.32;
  }
  // Brake a little for the hardest bends unless boosting through them.
  if (Math.abs(curve) > 4.5 && kart.boost <= 0) target *= 0.82;

  const accel = kart.speed < target ? 3400 : 7000;
  kart.speed += clamp(target - kart.speed, -accel * dt, accel * dt);
  kart.z += kart.speed * dt;

  // Racing line: lean to the inside of the bend, plus a living wobble.
  kart.wobble += dt * (0.7 + kart.aggression * 0.5);
  const inside = clamp(-curve * 0.11, -0.62, 0.62);
  const wanted = clamp(inside + kart.laneBias + Math.sin(kart.wobble) * 0.22, -0.82, 0.82);
  kart.offset += clamp(wanted - kart.offset, -dt * 0.9, dt * 0.9);

  if (kart.shield > 0) kart.shield -= dt;

  // Rivals spend items: boosts on straights, peels when someone is close.
  if (kart.item && rng() < dt * (0.25 + kart.aggression * 0.5)) {
    return kart.item;
  }
  return null;
}
