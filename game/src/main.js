// main.js — Lantern Loop Grand Prix: game states, input, player physics,
// collisions, laps and the finish. Rendering lives in render.js, the
// overlay in hud.js, rivals in karts.js, pickups in items.js.
//
// Race flow: title grid -> lantern countdown -> 3 laps against 7 rivals
// -> results board. ?shot=start|play|items|end&seed=1 freezes a
// deterministic scene for screenshots.

import { clamp, makeRng, overlap } from "./random.js";
import { buildTrack, minimapOutline, resetItemBoxes, SEGMENT_LENGTH } from "./track.js";
import { MAX_SPEED, driveRival, makeKart, playerPlace, standings } from "./karts.js";
import { ITEMS, hitKart, rollItem, useItem } from "./items.js";
import { renderRace } from "./render.js";
import { drawConfetti, drawCountdown, drawHud, drawResults, drawTitle } from "./hud.js";
import { engine, engineOff, sfx, wakeAudio } from "./audio.js";

const TOTAL_LAPS = 3;
const canvas = document.getElementById("screen");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(location.search);
const shot = params.get("shot");
const seed = Number(params.get("seed") || 1);

const keys = new Set();
addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
    event.preventDefault();
  }
  wakeAudio();
  if (event.repeat) return;
  keys.add(event.code);
  if (event.code === "Enter" && game.state === "title") startCountdown();
  if (event.code === "KeyR" && game.state !== "title") resetRace(), startCountdown();
  if (event.code === "Space" && game.state === "race") spendItem();
});
addEventListener("keyup", (event) => keys.delete(event.code));
canvas.addEventListener("pointerdown", () => {
  wakeAudio();
  if (game.state === "title") startCountdown();
  else if (game.state === "race") spendItem();
  else if (game.state === "finished") resetRace(), startCountdown();
});

const down = (...codes) => codes.some((code) => keys.has(code));

let game;
function resetRace() {
  const track = buildTrack(seed);
  resetItemBoxes(track);
  const karts = [];
  // Rivals fill grid slots 0..6 (fastest at the front), player slot 7.
  for (let slot = 0; slot < 7; slot++) karts.push(makeKart(slot + 1, slot));
  const player = makeKart(0, 7);
  karts.push(player);
  game = {
    track,
    outline: minimapOutline(track),
    karts,
    player,
    peels: [],
    particles: [],
    confetti: [],
    state: "title",
    time: 0,
    raceTime: 0,
    lapStart: 0,
    bestLap: 0,
    countdown: 0,
    lastCount: 4,
    place: 8,
    order: standings(karts, track.length),
    message: "",
    messageTime: 0,
    steerVisual: 0,
    drifting: false,
    offroad: false,
    skyShift: 0,
    hillShift: 0,
    bumpCooldown: 0,
    shortcutLap: 0,
    rng: makeRng(seed * 31337 + 7),
    totalLaps: TOTAL_LAPS,
  };
}

function startCountdown() {
  game.state = "countdown";
  game.countdown = 3.4;
  game.lastCount = 4;
}

function say(message, seconds = 2.2) {
  game.message = message;
  game.messageTime = seconds;
}

function burst(offset, z, color) {
  for (let i = 0; i < 26; i++) {
    game.particles.push({
      x: 640 + offset * 160 + (game.rng() - 0.5) * 120,
      y: 600 + (game.rng() - 0.5) * 60,
      vx: (game.rng() - 0.5) * 420,
      vy: -game.rng() * 380 - 60,
      age: 0,
      color,
      z,
    });
  }
}

function spendItem() {
  const before = game.player.item;
  const message = useItem(game.player, world());
  if (message) say(message);
  if (before?.id === "firefly") sfx.boost();
  if (before?.id === "comet") sfx.horn();
}

function world() {
  return { karts: game.karts, peels: game.peels, trackLength: game.track.length, burst };
}

function wrapLap(kart) {
  const length = game.track.length;
  if (kart.z >= length) {
    kart.z -= length;
    kart.lap += 1;
    if (kart.lap > TOTAL_LAPS && !kart.finished) {
      kart.finished = true;
      kart.finishTime = game.raceTime;
      if (kart.isPlayer) finishRace();
    } else if (kart.isPlayer && game.state === "race") {
      const lapTime = game.raceTime - game.lapStart;
      if (game.lapStart > 0 && (!game.bestLap || lapTime < game.bestLap)) game.bestLap = lapTime;
      game.lapStart = game.raceTime;
      say(kart.lap === TOTAL_LAPS ? "FINAL LAP!" : `Lap ${kart.lap} of ${TOTAL_LAPS}`);
      sfx.lap();
    }
  }
  if (kart.z < -length) kart.z += length;
}

function finishRace() {
  game.state = "finished";
  const rng = makeRng(99);
  game.confetti = Array.from({ length: 150 }, () => ({
    x: rng() * 1280,
    y: rng() * 760,
    fall: 90 + rng() * 160,
    sway: rng() * 6.28,
    spin: 2 + rng() * 5,
    size: 8 + rng() * 10,
  }));
  engineOff();
  sfx.finish();
}

function updatePlayer(dt) {
  const player = game.player;
  const segment = game.track.segmentAt(player.z + 990);
  const speedRatio = player.speed / MAX_SPEED;
  const steer = (down("ArrowLeft", "KeyA") ? -1 : 0) + (down("ArrowRight", "KeyD") ? 1 : 0);
  game.steerVisual += (steer - game.steerVisual) * Math.min(1, dt * 10);

  const onShortcut = segment.shortcut && player.offset > -1.95 && player.offset < -0.92;
  game.offroad = Math.abs(player.offset) > 1.02 && !onShortcut;
  if (onShortcut && game.shortcutLap !== player.lap && player.speed > 4000) {
    game.shortcutLap = player.lap;
    say("Shortcut! Packed-earth cut!");
  }

  if (player.spin > 0) {
    player.spin -= dt;
    player.speed = Math.max(0, player.speed - 9000 * dt);
  } else if (game.state === "race") {
    const maxSpeed = player.boost > 0 ? MAX_SPEED * 1.34
      : game.offroad ? MAX_SPEED * 0.38 : MAX_SPEED;
    if (player.boost > 0) player.boost -= dt;
    if (down("ArrowUp", "KeyW") || player.boost > 0) {
      player.speed += (player.boost > 0 ? 6200 : 3900) * dt;
    } else {
      player.speed -= 2600 * dt;
    }
    if (down("ArrowDown", "KeyS")) player.speed -= 8200 * dt;
    player.speed = clamp(player.speed, 0, maxSpeed + (player.speed > maxSpeed ? -6000 * dt : 0));

    // Drift: hold SHIFT through a bend, release for the boost.
    const wantsDrift = down("ShiftLeft", "ShiftRight") && steer !== 0 && player.speed > 5200;
    if (wantsDrift) {
      if (!game.drifting) player.driftCharge = 0;
      game.drifting = true;
      player.driftCharge = clamp(player.driftCharge + dt / 1.15, 0, 1);
      player.speed -= 500 * dt;
    } else if (game.drifting) {
      game.drifting = false;
      if (player.driftCharge > 0.35) {
        player.boost = Math.max(player.boost, 0.7 + player.driftCharge * 1.5);
        say(player.driftCharge > 0.9 ? "Perfect drift boost!" : "Drift boost!", 1.4);
        sfx.boost();
        burst(player.offset, player.z, "#4dd0c4");
      }
      player.driftCharge = 0;
    }

    const steerPower = (game.drifting ? 3.1 : 2.25) * clamp(speedRatio, 0, 1.2);
    player.offset += steer * steerPower * dt;
    player.offset -= segment.curve * speedRatio * dt * 0.30;
  } else if (game.state === "finished") {
    player.speed = Math.max(2600, player.speed - 3000 * dt);
    player.offset += (0 - player.offset) * dt * 0.8;
  }

  player.offset = clamp(player.offset, -2.45, 2.45);
  if (Math.abs(player.offset) > 2.3 && player.speed > 5000) {
    player.speed *= 1 - dt * 2.2; // lantern poles are not soft
  }
  if (player.shield > 0) player.shield -= dt;
  player.z += player.speed * dt;
  wrapLap(player);
  game.skyShift += segment.curve * speedRatio * dt * 26;
  game.hillShift += segment.curve * speedRatio * dt * 60;
}

function updateRivals(dt) {
  const player = game.player;
  for (const kart of game.karts) {
    if (kart.isPlayer) continue;
    if (game.state === "title" || game.state === "countdown") continue;
    const segment = game.track.segmentAt(kart.z + 600);
    const gap = (player.lap - kart.lap) * game.track.length + (player.z - kart.z);
    const spent = driveRival(kart, dt, segment.curve, gap, game.rng);
    if (spent) {
      const message = useItem(kart, world());
      if (message) say(message);
    }
    wrapLap(kart);
  }
}

function updatePickups(dt) {
  for (const seg of game.track.segments) {
    for (const box of seg.boxes) if (box.taken > 0) box.taken -= dt;
  }
  for (const kart of game.karts) {
    if (kart.finished || kart.spin > 0) continue;
    if (kart.itemTimer > 0) {
      kart.itemTimer -= dt;
      if (kart.itemTimer <= 0) {
        const place = game.order.findIndex((k) => k === kart) + 1;
        kart.item = rollItem(place, game.karts.length, game.rng);
        if (kart.isPlayer) {
          say(`${kart.item.label}!  [SPACE]`, 2.4);
          sfx.itemReady();
        }
      }
      continue;
    }
    if (kart.item) continue;
    const segment = game.track.segmentAt(kart.z + 500);
    for (const box of segment.boxes) {
      if (box.taken > 0) continue;
      if (Math.abs(kart.offset - box.offset) < 0.45) {
        box.taken = 7;
        kart.itemTimer = 0.9;
        if (kart.isPlayer) sfx.pickup();
        break;
      }
    }
  }
}

function updateHazards(dt) {
  game.bumpCooldown -= dt;
  const player = game.player;
  // Kart-to-kart bumps.
  for (const kart of game.karts) {
    if (kart.isPlayer) continue;
    const dz = kart.z - player.z;
    if (Math.abs(dz) < 420 && overlap(player.offset, 0.44, kart.offset, 0.44, 0.9)) {
      if (dz > 0 && player.speed > kart.speed) player.speed = Math.max(kart.speed * 0.94, player.speed - 2600 * dt * 8);
      player.offset += (player.offset < kart.offset ? -1 : 1) * dt * 1.6;
      if (game.bumpCooldown <= 0 && player.speed > 3000) {
        game.bumpCooldown = 0.7;
        sfx.bump();
        say(`Bump! ${kart.name} holds the line`, 1.2);
      }
    }
  }
  // Melon peels wait for wheels.
  for (let i = game.peels.length - 1; i >= 0; i--) {
    const peel = game.peels[i];
    peel.age += dt;
    if (peel.age > 45) { game.peels.splice(i, 1); continue; }
    for (const kart of game.karts) {
      if (kart.finished || kart.spin > 0) continue;
      if (peel.age < 0.6 && peel.owner === kart.index) continue;
      let dz = kart.z - peel.z;
      if (dz > game.track.length / 2) dz -= game.track.length;
      if (dz < -game.track.length / 2) dz += game.track.length;
      if (Math.abs(dz) < 300 && Math.abs(kart.offset - peel.offset) < 0.34) {
        const spun = hitKart(kart);
        game.peels.splice(i, 1);
        burst(kart.offset, kart.z, "#7be495");
        if (kart.isPlayer) {
          say(spun ? "Melon Peel! You spin!" : "Shield ate the peel!");
          if (spun) sfx.spin();
        } else if (spun && Math.abs(kart.z - player.z) < 6000) {
          say(`${kart.name} found a peel!`, 1.6);
        }
        break;
      }
    }
  }
}

function update(dt) {
  game.time += dt;
  if (game.messageTime > 0) game.messageTime -= dt;

  if (game.state === "countdown") {
    game.countdown -= dt;
    const count = Math.ceil(game.countdown);
    if (count !== game.lastCount && count >= 1 && count <= 3) {
      game.lastCount = count;
      sfx.countBeep();
    }
    if (game.countdown <= 0) {
      game.state = "race";
      game.raceTime = 0;
      game.lapStart = 0;
      say("GO! GO! GO!", 1.6);
      sfx.goBeep();
    }
  }
  if (game.state === "race") game.raceTime += dt;
  if (game.state === "race" || game.state === "finished") {
    updatePlayer(dt);
    updateRivals(dt);
    updatePickups(dt);
    updateHazards(dt);
    engine(clamp(game.player.speed / MAX_SPEED, 0, 1.3), game.player.boost > 0);
  } else {
    engineOff();
  }

  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 900 * dt;
    if (p.age > 0.9) game.particles.splice(i, 1);
  }

  game.order = standings(game.karts, game.track.length);
  game.place = playerPlace(game.karts, game.track.length);
}

function draw() {
  renderRace(ctx, game);
  for (const p of game.particles) {
    ctx.globalAlpha = clamp(1 - p.age / 0.9, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, 6.29);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (game.state === "title") {
    drawTitle(ctx, game);
  } else if (game.state === "countdown") {
    drawHud(ctx, game);
    drawCountdown(ctx, game.countdown);
  } else if (game.state === "finished") {
    drawHud(ctx, game);
    drawConfetti(ctx, game.confetti, game.time);
    drawResults(ctx, game);
  } else {
    drawHud(ctx, game);
  }
}

// ---- deterministic screenshot scenes -----------------------------------

function placeKart(kart, z, offset, lap, speed) {
  kart.z = z;
  kart.offset = offset;
  kart.lap = lap;
  kart.speed = speed;
}

function setupShot(name) {
  const length = game.track.length;
  const byName = Object.fromEntries(game.karts.map((k) => [k.name, k]));
  if (name === "start") {
    game.state = "title";
    game.time = 1.35;
    game.player.offset = -0.55; // frame the grid beside the title card
    game.message = "";
  } else if (name === "play") {
    game.state = "race";
    game.time = 2.4;
    game.raceTime = 83.417;
    game.bestLap = 41.208;
    const z = length * 0.315;
    placeKart(game.player, z, -0.18, 2, 11200);
    game.player.boost = 1.6;
    game.player.item = ITEMS.firefly;
    placeKart(byName.MIRA, z + 3450, 0.34, 2, 10800);
    placeKart(byName.TOBI, z + 2150, -0.48, 2, 10600);
    byName.TOBI.shield = 6;
    placeKart(byName.SANA, z - 1900, 0.5, 2, 10400);
    placeKart(byName.RUE, z - 3400, -0.4, 2, 10200);
    placeKart(byName.KOBO, z - 5200, 0.2, 2, 10000);
    placeKart(byName.PIP, z - 7300, -0.55, 2, 9800);
    placeKart(byName.NOA, z - 9800, 0.45, 2, 9600);
    game.peels.push({ z: z + 4300, offset: 0.12, owner: 2, age: 3 });
    game.steerVisual = 0.55;
    say("Catch Mira — boost ready!", 3);
  } else if (name === "items") {
    game.state = "race";
    game.time = 3.1;
    game.raceTime = 121.864;
    game.bestLap = 40.512;
    // Park the camera just before an item-box row so the boxes glow ahead.
    const boxSeg = game.track.segments.find((s) => s.boxes.length && s.index > game.track.segments.length * 0.45);
    const z = boxSeg.index * SEGMENT_LENGTH - 3100;
    placeKart(game.player, z, 0.1, 3, 10900);
    game.player.item = ITEMS.comet;
    placeKart(byName.MIRA, z + 4150, -0.3, 3, 10700);
    placeKart(byName.SANA, z + 2950, 0.45, 3, 10500);
    byName.SANA.shield = 7;
    placeKart(byName.TOBI, z + 1800, -0.52, 3, 10300);
    placeKart(byName.RUE, z - 1500, 0.55, 3, 10100);
    placeKart(byName.KOBO, z - 3300, -0.25, 3, 9900);
    placeKart(byName.PIP, z - 5600, 0.4, 3, 9700);
    placeKart(byName.NOA, z - 8200, -0.5, 3, 9500);
    game.peels.push({ z: z + 5200, offset: -0.15, owner: 1, age: 4 });
    game.steerVisual = -0.4;
    say("Comet Horn ready — final lap!", 3);
  } else if (name === "end") {
    game.state = "finished";
    game.time = 4.2;
    game.raceTime = 128.456;
    game.bestLap = 40.512;
    placeKart(game.player, -2650, -0.1, 4, 6200);
    game.player.finished = true;
    game.player.finishTime = 128.456;
    const finishers = [
      ["MIRA", 950, 0.42, 129.9], ["TOBI", 2150, -0.5, 131.4],
      ["SANA", -1900, 0.55, 0], ["RUE", -3100, -0.35, 0],
      ["KOBO", -4600, 0.25, 0], ["PIP", -6400, -0.5, 0], ["NOA", -8600, 0.4, 0],
    ];
    for (const [racer, z, offset, finishTime] of finishers) {
      const kart = byName[racer];
      placeKart(kart, z, offset, finishTime ? 4 : 3, 9000);
      if (finishTime) { kart.finished = true; kart.finishTime = finishTime; }
    }
    finishRace();
    game.state = "finished";
    game.time = 4.2;
  }
  game.order = standings(game.karts, game.track.length);
  game.place = playerPlace(game.karts, game.track.length);
}

resetRace();
if (shot) setupShot(shot);

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shot) update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
