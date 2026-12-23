// items.js — pickups of the Lantern Loop. Item boxes float in rows over
// the track; driving through one spins a short roulette, then the item
// waits in your slot until you spend it. Trailing racers draw stronger
// items, so a comeback is always one good box away.

export const ITEMS = {
  firefly: {
    id: "firefly",
    label: "Firefly Boost",
    short: "BOOST",
    color: "#ffd93d",
    blurb: "A jar of festival fireflies bursts into speed.",
  },
  shield: {
    id: "shield",
    label: "Lantern Shield",
    short: "SHIELD",
    color: "#4dd0c4",
    blurb: "A paper lantern bubble that eats one hit.",
  },
  peel: {
    id: "peel",
    label: "Melon Peel",
    short: "PEEL",
    color: "#7be495",
    blurb: "Drop it behind you. Someone will find it.",
  },
  comet: {
    id: "comet",
    label: "Comet Horn",
    short: "HORN",
    color: "#ff6b81",
    blurb: "One bright blast spins every kart nearby.",
  },
};

// place 1 draws defence, last place draws the big comeback tools.
export function rollItem(place, fieldSize, rng) {
  const behind = (place - 1) / Math.max(1, fieldSize - 1); // 0 leader, 1 last
  const roll = rng();
  if (behind > 0.55 && roll < 0.30) return ITEMS.comet;
  if (roll < 0.38) return ITEMS.firefly;
  if (roll < 0.62) return ITEMS.peel;
  if (roll < 0.85) return ITEMS.shield;
  return behind > 0.3 ? ITEMS.comet : ITEMS.firefly;
}

// Apply a spent item. Returns a message for the HUD, or null.
// `world` carries { karts, peels, trackLength, burst(x, z, color) }.
export function useItem(kart, world) {
  const item = kart.item;
  if (!item) return null;
  kart.item = null;

  if (item.id === "firefly") {
    kart.boost = Math.max(kart.boost, 2.4);
    world.burst(kart.offset, kart.z, item.color);
    return kart.isPlayer ? "Firefly Boost!" : null;
  }
  if (item.id === "shield") {
    kart.shield = 9;
    return kart.isPlayer ? "Lantern Shield up!" : null;
  }
  if (item.id === "peel") {
    world.peels.push({
      z: kart.z - 420,
      offset: kart.offset,
      owner: kart.index,
      age: 0,
    });
    return kart.isPlayer ? "Melon Peel dropped!" : null;
  }
  if (item.id === "comet") {
    let hit = 0;
    for (const other of world.karts) {
      if (other === kart || other.finished) continue;
      const dz = Math.abs(other.z - kart.z);
      if (dz < 2600 && Math.abs(other.offset - kart.offset) < 0.9) {
        if (hitKart(other)) hit++;
      }
    }
    world.burst(kart.offset, kart.z, item.color);
    return kart.isPlayer ? `Comet Horn — ${hit} spun!` : null;
  }
  return null;
}

// A hit spins a kart exactly once; a shield eats the hit instead.
// Returns true when the kart actually spun.
export function hitKart(kart) {
  if (kart.finished || kart.spin > 0) return false;
  if (kart.shield > 0) {
    kart.shield = 0;
    return false;
  }
  kart.spin = 1.15;
  kart.boost = 0;
  kart.driftCharge = 0;
  return true;
}
