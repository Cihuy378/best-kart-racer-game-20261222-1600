// hud.js — everything drawn over the race: lap counter, position, item
// slot, minimap, speedometer, countdown lights, title card and the
// finish/results board. Big, high-contrast, readable at a glance.

import { clamp, formatTime, ordinal } from "./random.js";
import { roundRect } from "./render.js";

const INK = "#fff6e0";
const PANEL = "rgba(22,15,52,0.78)";
const GOLD = "#ffd93d";
const CORAL = "#ff6b81";
const TEAL = "#4dd0c4";

function panel(ctx, x, y, w, h, r = 16) {
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,217,61,0.55)";
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, r);
  ctx.stroke();
}

function text(ctx, value, x, y, size, color = INK, align = "left", weight = 900) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(value, x, y);
}

export function drawHud(ctx, game) {
  const { player, place, raceTime, totalLaps } = game;

  // Lap counter, top-left.
  panel(ctx, 22, 20, 196, 86);
  text(ctx, "LAP", 42, 46, 20, TEAL);
  text(ctx, `${Math.min(player.lap, totalLaps)}/${totalLaps}`, 42, 82, 44, INK);
  if (player.lap === totalLaps && !player.finished) {
    text(ctx, "FINAL!", 150, 82, 20, CORAL, "center");
  }

  // Position, top-right, huge.
  panel(ctx, 1280 - 218, 20, 196, 86);
  text(ctx, "POSITION", 1280 - 42, 46, 20, TEAL, "right");
  text(ctx, ordinal(place), 1280 - 118, 84, 46, place === 1 ? GOLD : INK, "center");
  text(ctx, "/ 8", 1280 - 52, 88, 26, "#cdbcf5", "center");

  // Race clock + best lap under the lap panel.
  panel(ctx, 22, 118, 196, 84);
  text(ctx, "TIME", 42, 138, 15, TEAL);
  text(ctx, formatTime(raceTime), 42, 164, 25, INK);
  if (game.bestLap) text(ctx, `best lap ${formatTime(game.bestLap)}`, 42, 190, 15, GOLD, "left", 700);

  drawItemSlot(ctx, game);
  drawMinimap(ctx, game);
  drawSpeedometer(ctx, game);

  // Centre message (pickups, final lap, shortcut found...).
  if (game.message && game.messageTime > 0) {
    const alpha = clamp(game.messageTime, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.font = `900 40px "Trebuchet MS", sans-serif`;
    const w = ctx.measureText(game.message).width + 56;
    panel(ctx, 640 - w / 2, 128, w, 62, 31);
    text(ctx, game.message, 640, 160, 40, GOLD, "center");
    ctx.globalAlpha = 1;
  }

  // Wrong-way / off-track nudge.
  if (game.offroad && player.speed > 1500 && !player.finished) {
    text(ctx, "OFF TRACK — back to the lanterns!", 640, 640, 24, CORAL, "center");
  }
}

function drawItemSlot(ctx, game) {
  const x = 22;
  const y = 720 - 148;
  panel(ctx, x, y, 128, 128, 20);
  text(ctx, "ITEM", x + 64, y + 22, 16, TEAL, "center");
  const { player } = game;
  if (player.itemTimer > 0) {
    const spin = ["BOOST", "PEEL", "SHIELD", "HORN"][Math.floor(game.time * 14) % 4];
    text(ctx, "?", x + 64, y + 66, 52, GOLD, "center");
    text(ctx, spin, x + 64, y + 106, 17, INK, "center");
  } else if (player.item) {
    const item = player.item;
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(x + 64, y + 62, 30, 0, 6.29);
    ctx.fill();
    text(ctx, itemIcon(item.id), x + 64, y + 64, 34, "#241847", "center");
    text(ctx, item.short, x + 64, y + 108, 18, item.color, "center");
  } else {
    ctx.strokeStyle = "rgba(255,246,224,0.35)";
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    roundRect(ctx, x + 34, y + 38, 60, 60, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, "grab a ?", x + 64, y + 112, 15, "#cdbcf5", "center", 700);
  }
  if (player.shield > 0) text(ctx, "🛡 shield on", x + 64, y - 16, 16, TEAL, "center", 800);
}

function itemIcon(id) {
  return { firefly: "✦", shield: "◉", peel: "🍈", comet: "♪" }[id] || "?";
}

function drawMinimap(ctx, game) {
  const x = 1280 - 196;
  const y = 720 - 226;
  const w = 174;
  const h = 196;
  panel(ctx, x, y, w, h, 18);
  text(ctx, "LANTERN LOOP", x + w / 2, y + 20, 14, TEAL, "center", 800);
  const outline = game.outline;
  const px = (p) => x + 18 + p.x * (w - 36);
  const py = (p) => y + 38 + p.y * (h - 56);
  ctx.strokeStyle = "rgba(255,233,201,0.85)";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  outline.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p), py(p)) : ctx.lineTo(px(p), py(p))));
  ctx.closePath();
  ctx.stroke();
  // Start tick.
  const start = outline[2];
  ctx.fillStyle = GOLD;
  ctx.fillRect(px(start) - 5, py(start) - 2, 10, 4);
  for (const kart of game.karts) {
    const idx = Math.floor((((kart.z % game.track.length) + game.track.length) % game.track.length)
      / game.track.length * outline.length) % outline.length;
    const p = outline[idx];
    ctx.fillStyle = kart.body;
    ctx.strokeStyle = kart.isPlayer ? "#ffffff" : "rgba(20,14,46,0.8)";
    ctx.lineWidth = kart.isPlayer ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(px(p), py(p), kart.isPlayer ? 7 : 5, 0, 6.29);
    ctx.fill();
    ctx.stroke();
  }
}

function drawSpeedometer(ctx, game) {
  const kmh = Math.round((game.player.speed / 11800) * 148);
  const x = 1280 - 330;
  const y = 720 - 96;
  panel(ctx, x, y, 112, 76, 18);
  text(ctx, String(kmh), x + 56, y + 34, 40, game.player.boost > 0 ? GOLD : INK, "center");
  text(ctx, "km/h", x + 56, y + 62, 15, TEAL, "center", 800);
  if (game.player.driftCharge > 0.05) {
    const w = 112 * clamp(game.player.driftCharge, 0, 1);
    ctx.fillStyle = game.player.driftCharge > 0.85 ? CORAL : TEAL;
    roundRect(ctx, x, y - 16, w, 9, 4);
    ctx.fill();
    text(ctx, "DRIFT", x + 56, y - 30, 13, INK, "center", 800);
  }
}

export function drawCountdown(ctx, count) {
  // Three lantern lights, then GO.
  const lit = count >= 3 ? 0 : count >= 2 ? 1 : count >= 1 ? 2 : 3;
  panel(ctx, 640 - 150, 150, 300, 128, 24);
  for (let i = 0; i < 3; i++) {
    const x = 640 + (i - 1) * 84;
    const on = lit > i;
    ctx.fillStyle = on ? (count <= 0 ? "#7be495" : CORAL) : "rgba(255,246,224,0.18)";
    ctx.beginPath();
    ctx.ellipse(x, 198, 30, 36, 0, 0, 6.29);
    ctx.fill();
    if (on) {
      ctx.strokeStyle = "rgba(255,240,200,0.8)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, 198, 38, 44, 0, 0, 6.29);
      ctx.stroke();
    }
  }
  const label = count > 0 ? String(Math.ceil(count)) : "GO!";
  text(ctx, label, 640, 258, 34, count > 0 ? INK : "#7be495", "center");
}

export function drawTitle(ctx, game) {
  // Title card over the live grid: the karts stay visible behind it.
  panel(ctx, 56, 84, 560, 392, 26);
  text(ctx, "🏮 LANTERN LOOP", 92, 150, 54, GOLD);
  text(ctx, "GRAND PRIX", 92, 206, 54, INK);
  text(ctx, "Eight karts. Three laps. One festival dusk.", 92, 254, 22, TEAL, "left", 700);
  const lines = [
    "↑ accelerate    ↓ brake    ← → steer",
    "SHIFT drift — release for a boost",
    "SPACE use item from a glowing ? box",
    "Cut the hairpin on the pale earth shortcut",
  ];
  lines.forEach((line, i) => text(ctx, line, 92, 300 + i * 30, 19, "#e8ddff", "left", 700));
  const pulse = 0.65 + Math.sin(game.time * 4) * 0.35;
  ctx.globalAlpha = pulse;
  text(ctx, "Press ENTER to race", 92, 446, 28, CORAL);
  ctx.globalAlpha = 1;
  // Grid card, bottom-left: who you are up against.
  panel(ctx, 56, 720 - 208, 300, 184, 20);
  text(ctx, "STARTING GRID", 80, 720 - 180, 17, TEAL);
  game.order.forEach((kart, i) => {
    const y = 720 - 152 + i * 17;
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.arc(92, y, 7, 0, 6.29);
    ctx.fill();
    text(ctx, `${i + 1}. ${kart.name}`, 110, y, 17, kart.isPlayer ? GOLD : INK, "left", kart.isPlayer ? 900 : 700);
  });
}

export function drawResults(ctx, game) {
  const playerPlace = game.order.findIndex((k) => k.isPlayer) + 1;
  panel(ctx, 640 - 300, 92, 600, 500, 28);
  text(ctx, playerPlace === 1 ? "🏆 YOU WIN!" : `FINISH — ${ordinal(playerPlace)}`, 640, 152, 52, GOLD, "center");
  text(ctx, `Lantern Loop Grand Prix · ${formatTime(game.raceTime)}`, 640, 196, 20, TEAL, "center", 700);
  game.order.forEach((kart, i) => {
    const y = 248 + i * 40;
    if (kart.isPlayer) {
      ctx.fillStyle = "rgba(255,217,61,0.18)";
      roundRect(ctx, 640 - 262, y - 19, 524, 38, 12);
      ctx.fill();
    }
    text(ctx, ordinal(i + 1), 640 - 238, y, 24, i === 0 ? GOLD : INK, "left");
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.arc(640 - 168, y, 11, 0, 6.29);
    ctx.fill();
    text(ctx, kart.name, 640 - 142, y, 24, kart.isPlayer ? GOLD : INK, "left");
    const detail = kart.finished
      ? formatTime(kart.finishTime)
      : i === 0 ? "—" : `+${(game.raceTime - game.order[0].finishTime + i * 1.7).toFixed(1)}s`;
    text(ctx, detail, 640 + 238, y, 21, "#cdbcf5", "right", 700);
  });
  const pulse = 0.65 + Math.sin(game.time * 4) * 0.35;
  ctx.globalAlpha = pulse;
  text(ctx, "Press R to race again", 640, 556, 24, CORAL, "center");
  ctx.globalAlpha = 1;
}

export function drawConfetti(ctx, pieces, time) {
  const colors = ["#ffd93d", "#ff6b81", "#4dd0c4", "#c39bff", "#7be495", "#ff8c42"];
  pieces.forEach((piece, i) => {
    const y = ((piece.y + time * piece.fall) % 760) - 20;
    const x = piece.x + Math.sin(time * 2 + piece.sway) * 26;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * piece.spin + piece.sway);
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
    ctx.restore();
  });
}
