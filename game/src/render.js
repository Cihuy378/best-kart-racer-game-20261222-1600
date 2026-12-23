// render.js — pseudo-3D festival renderer. The road is projected segment
// by segment from a chase camera; karts, lanterns, stalls, item boxes and
// peels are drawn back-to-front inside their segment so depth just works.
// Everything is vector shapes on one canvas: no images, no network.

import { clamp, lerp, makeRng } from "./random.js";
import { ROAD_WIDTH, SEGMENT_LENGTH } from "./track.js";

export const VIEW = {
  width: 1280,
  height: 720,
  cameraHeight: 1180,
  cameraDepth: 0.84,
  drawDistance: 105,
  fogDensity: 4.6,
};
export const PLAYER_Z = VIEW.cameraHeight * VIEW.cameraDepth;

const PALETTE = {
  groundA: "#173f3a",
  groundB: "#1d4a42",
  roadA: "#4a4368",
  roadB: "#524a72",
  rumbleA: "#ff6b81",
  rumbleB: "#ffe9c9",
  lane: "#ffe9c9",
  shortcut: "#d9b380",
  fog: "58,42,102",
};

const STARS = (() => {
  const rng = makeRng(4242);
  return Array.from({ length: 130 }, () => ({
    x: rng(), y: rng() * 0.42, r: 0.8 + rng() * 1.7, tw: rng() * 6.28,
  }));
})();

function project(p, cameraX, cameraY, cameraZ) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = (p.world.z || 0) - cameraZ;
  p.screen.scale = VIEW.cameraDepth / Math.max(1, p.camera.z);
  p.screen.x = Math.round(VIEW.width / 2 + (p.screen.scale * p.camera.x * VIEW.width) / 2);
  p.screen.y = Math.round(VIEW.height / 2 - (p.screen.scale * p.camera.y * VIEW.height) / 2);
  p.screen.w = Math.round((p.screen.scale * ROAD_WIDTH * VIEW.width) / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function drawSky(ctx, skyShift, hillShift, time) {
  const { width: W, height: H } = VIEW;
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  grad.addColorStop(0, "#1b1445");
  grad.addColorStop(0.45, "#4a2a72");
  grad.addColorStop(0.78, "#b34a6e");
  grad.addColorStop(1, "#ff9e64");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  for (const star of STARS) {
    const x = (((star.x * W + skyShift * 0.4) % W) + W) % W;
    ctx.globalAlpha = 0.45 + 0.4 * Math.sin(time * 2 + star.tw);
    ctx.fillStyle = "#fff6e0";
    ctx.beginPath();
    ctx.arc(x, star.y * H, star.r, 0, 6.29);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Low festival moon with a soft halo.
  const moonX = W * 0.8 + skyShift * 0.25;
  const moonY = H * 0.17;
  const halo = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 130);
  halo.addColorStop(0, "rgba(255,233,201,0.55)");
  halo.addColorStop(1, "rgba(255,233,201,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(moonX - 140, moonY - 140, 280, 280);
  ctx.fillStyle = "#ffe9c9";
  ctx.beginPath();
  ctx.arc(moonX, moonY, 42, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = "rgba(230,190,150,0.5)";
  ctx.beginPath();
  ctx.arc(moonX - 14, moonY - 8, 8, 0, 6.29);
  ctx.arc(moonX + 16, moonY + 14, 6, 0, 6.29);
  ctx.fill();

  drawRidge(ctx, hillShift * 0.5, H * 0.47, 90, "#33235e", 0.011);
  drawRidge(ctx, hillShift, H * 0.52, 64, "#241847", 0.017);
  drawTentLine(ctx, hillShift * 1.6, H * 0.545);
}

function drawRidge(ctx, shift, baseY, amp, color, freq) {
  const { width: W } = VIEW;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, baseY + amp);
  for (let x = 0; x <= W; x += 32) {
    const y = baseY - Math.abs(Math.sin((x + shift) * freq)) * amp
      - Math.sin((x + shift) * freq * 2.7) * amp * 0.3;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, baseY + amp + 80);
  ctx.lineTo(0, baseY + amp + 80);
  ctx.closePath();
  ctx.fill();
}

function drawTentLine(ctx, shift, baseY) {
  const { width: W } = VIEW;
  const colors = ["#ff6b81", "#ffd93d", "#4dd0c4", "#ff8c42", "#c39bff"];
  for (let i = -1; i < 14; i++) {
    const x = i * 110 - ((shift % 110) + 110) % 110;
    ctx.fillStyle = "#1a1238";
    ctx.beginPath();
    ctx.moveTo(x, baseY + 26);
    ctx.lineTo(x + 34, baseY - 16);
    ctx.lineTo(x + 68, baseY + 26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = colors[((i % 5) + 5) % 5];
    ctx.beginPath();
    ctx.arc(x + 34, baseY - 20, 4, 0, 6.29);
    ctx.fill();
  }
}

function drawSegment(ctx, seg, time) {
  const { width: W } = VIEW;
  const p1 = seg.p1.screen;
  const p2 = seg.p2.screen;
  const c = seg.color;
  ctx.fillStyle = c ? PALETTE.groundB : PALETTE.groundA;
  ctx.fillRect(0, p2.y, W, p1.y - p2.y);

  const r1 = p1.w / 7;
  const r2 = p2.w / 7;
  polygon(ctx, p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y,
    c ? PALETTE.rumbleA : PALETTE.rumbleB);
  polygon(ctx, p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y,
    c ? PALETTE.rumbleA : PALETTE.rumbleB);
  polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
    c ? PALETTE.roadA : PALETTE.roadB);

  if (seg.shortcut) {
    // Packed-earth shortcut strip inside the hairpin.
    polygon(ctx,
      p1.x - p1.w * 1.85, p1.y, p1.x - p1.w * 1.02, p1.y,
      p2.x - p2.w * 1.02, p2.y, p2.x - p2.w * 1.85, p2.y, PALETTE.shortcut);
  }

  if (seg.startLine) {
    const cols = 10;
    for (let i = 0; i < cols; i++) {
      const fx1 = -1 + (i / cols) * 2;
      const fx2 = -1 + ((i + 1) / cols) * 2;
      polygon(ctx,
        p1.x + p1.w * fx1, p1.y, p1.x + p1.w * fx2, p1.y,
        p2.x + p2.w * fx2, p2.y, p2.x + p2.w * fx1, p2.y,
        (i + seg.index) % 2 ? "#17122e" : "#fff6e0");
    }
  } else if (c === 0) {
    const l1 = p1.w * 0.018;
    const l2 = p2.w * 0.018;
    for (const laneX of [-0.34, 0.34]) {
      polygon(ctx,
        p1.x + p1.w * laneX - l1, p1.y, p1.x + p1.w * laneX + l1, p1.y,
        p2.x + p2.w * laneX + l2, p2.y, p2.x + p2.w * laneX - l2, p2.y, PALETTE.lane);
    }
  }

  if (seg.fog > 0.01) {
    ctx.fillStyle = `rgba(${PALETTE.fog},${seg.fog})`;
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  }
  void time;
}

// ---- roadside sprites -------------------------------------------------

function drawLantern(ctx, x, y, w, color, time, phase) {
  const h = w * 1.9;
  ctx.strokeStyle = "#241847";
  ctx.lineWidth = Math.max(2, w * 0.07);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h);
  ctx.stroke();
  const sway = Math.sin(time * 2.2 + phase) * w * 0.05;
  const lx = x + sway;
  const ly = y - h;
  const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, w * 0.85);
  glow.addColorStop(0, color);
  glow.addColorStop(1, "rgba(255,180,90,0)");
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, ly, w * 0.85, 0, 6.29);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(lx, ly, w * 0.30, w * 0.38, 0, 0, 6.29);
  ctx.fill();
  ctx.strokeStyle = "rgba(60,30,20,0.45)";
  ctx.lineWidth = Math.max(1, w * 0.03);
  for (const f of [-0.55, 0, 0.55]) {
    ctx.beginPath();
    ctx.ellipse(lx, ly, Math.max(1, w * 0.30 * Math.abs(f)), w * 0.38, 0, 0, 6.29);
    ctx.stroke();
  }
  ctx.fillStyle = "#3a2410";
  ctx.fillRect(lx - w * 0.13, ly - w * 0.44, w * 0.26, w * 0.09);
  ctx.fillRect(lx - w * 0.13, ly + w * 0.35, w * 0.26, w * 0.09);
}

function drawStall(ctx, x, y, w, color) {
  ctx.fillStyle = "#2c1c50";
  ctx.fillRect(x - w * 0.7, y - w * 0.75, w * 1.4, w * 0.75);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.9, y - w * 0.75);
  ctx.lineTo(x, y - w * 1.45);
  ctx.lineTo(x + w * 0.9, y - w * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,246,224,0.85)";
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(x + i * w * 0.3, y - w * 0.55, w * 0.09, 0, 6.29);
    ctx.fill();
  }
}

function drawTree(ctx, x, y, w, color) {
  ctx.fillStyle = "#3a2410";
  ctx.fillRect(x - w * 0.08, y - w * 0.8, w * 0.16, w * 0.8);
  ctx.fillStyle = color;
  for (const [dx, dy, r] of [[0, -1.25, 0.62], [-0.45, -0.95, 0.45], [0.45, -0.95, 0.45]]) {
    ctx.beginPath();
    ctx.arc(x + dx * w, y + dy * w, r * w, 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = "#ffd93d";
  for (const [dx, dy] of [[-0.3, -1.2], [0.25, -1.45], [0.05, -0.95]]) {
    ctx.beginPath();
    ctx.arc(x + dx * w, y + dy * w, w * 0.07, 0, 6.29);
    ctx.fill();
  }
}

function drawBanner(ctx, seg, color, time) {
  const p = seg.p1.screen;
  const topY = p.y - p.w * 0.62;
  const sway = Math.sin(time * 3 + seg.index) * p.w * 0.02;
  ctx.strokeStyle = "rgba(255,233,201,0.8)";
  ctx.lineWidth = Math.max(1.5, p.w * 0.012);
  ctx.beginPath();
  ctx.moveTo(p.x - p.w * 1.5, topY);
  ctx.quadraticCurveTo(p.x, topY + p.w * 0.16 + sway, p.x + p.w * 1.5, topY);
  ctx.stroke();
  const flags = ["#ff6b81", "#ffd93d", "#4dd0c4", color, "#c39bff", "#ff8c42", "#7be495"];
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.5) / 7;
    const fx = lerp(p.x - p.w * 1.5, p.x + p.w * 1.5, t);
    const fy = topY + Math.sin(t * Math.PI) * (p.w * 0.08 + sway * 0.5);
    const fw = p.w * 0.16;
    ctx.fillStyle = flags[i];
    ctx.beginPath();
    ctx.moveTo(fx - fw / 2, fy);
    ctx.lineTo(fx + fw / 2, fy);
    ctx.lineTo(fx, fy + fw * 1.25);
    ctx.closePath();
    ctx.fill();
  }
}

function drawArch(ctx, seg, time) {
  const p = seg.p1.screen;
  const postW = Math.max(4, p.w * 0.09);
  const topY = p.y - p.w * 0.78;
  for (const side of [-1, 1]) {
    const x = p.x + side * p.w * 1.28;
    ctx.fillStyle = "#2a9d8f";
    ctx.fillRect(x - postW / 2, topY, postW, p.y - topY);
    ctx.fillStyle = "#ffd93d";
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(x - postW / 2, topY + (p.y - topY) * (i / 5), postW, (p.y - topY) / 10);
    }
  }
  const beamH = p.w * 0.20;
  ctx.fillStyle = "#241847";
  roundRect(ctx, p.x - p.w * 1.42, topY - beamH, p.w * 2.84, beamH, beamH * 0.3);
  ctx.fill();
  ctx.strokeStyle = "#ffd93d";
  ctx.lineWidth = Math.max(2, p.w * 0.016);
  roundRect(ctx, p.x - p.w * 1.42, topY - beamH, p.w * 2.84, beamH, beamH * 0.3);
  ctx.stroke();
  ctx.fillStyle = "#ffe9c9";
  ctx.font = `900 ${Math.max(10, beamH * 0.52)}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("🏮 LANTERN LOOP 🏮", p.x, topY - beamH / 2 + 1);
  // Lantern row under the beam.
  const colors = ["#ffb347", "#ff6b81", "#4dd0c4", "#ffd93d", "#c39bff"];
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const x = lerp(p.x - p.w * 1.3, p.x + p.w * 1.3, t);
    const y = topY + p.w * 0.07 + Math.sin(time * 2.4 + i) * p.w * 0.012;
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.ellipse(x, y, p.w * 0.045, p.w * 0.06, 0, 0, 6.29);
    ctx.fill();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawItemBox(ctx, x, y, size, time, phase) {
  const bob = Math.sin(time * 3.4 + phase) * size * 0.10;
  const cy = y - size * 0.75 + bob;
  const hue = ["#ffd93d", "#4dd0c4", "#ff6b81", "#c39bff"][Math.floor(time * 2 + phase) % 4];
  const glow = ctx.createRadialGradient(x, cy, 2, x, cy, size * 1.15);
  glow.addColorStop(0, "rgba(255,240,200,0.75)");
  glow.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, cy, size * 1.15, 0, 6.29);
  ctx.fill();
  ctx.save();
  ctx.translate(x, cy);
  ctx.rotate(Math.sin(time * 2 + phase) * 0.16);
  ctx.fillStyle = "rgba(255,250,235,0.92)";
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.18);
  ctx.fill();
  ctx.strokeStyle = hue;
  ctx.lineWidth = Math.max(2, size * 0.09);
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.18);
  ctx.stroke();
  ctx.fillStyle = hue;
  ctx.font = `900 ${size * 0.72}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 0, size * 0.04);
  ctx.restore();
}

function drawPeel(ctx, x, y, size) {
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(x, y, size * 0.55, size * 0.16, 0, 0, 6.29);
  ctx.fill();
  ctx.strokeStyle = "#7be495";
  ctx.lineWidth = Math.max(2, size * 0.16);
  ctx.lineCap = "round";
  for (const dir of [-1, -0.35, 0.35, 1]) {
    ctx.beginPath();
    ctx.moveTo(x, y - size * 0.1);
    ctx.quadraticCurveTo(x + dir * size * 0.5, y - size * 0.55, x + dir * size * 0.72, y - size * 0.05);
    ctx.stroke();
  }
  ctx.fillStyle = "#a7e8b0";
  ctx.beginPath();
  ctx.arc(x, y - size * 0.18, size * 0.18, 0, 6.29);
  ctx.fill();
}

// ---- karts ------------------------------------------------------------

export function drawKart(ctx, kart, x, y, w, opts = {}) {
  const { steer = 0, time = 0, showName = false, place = null } = opts;
  const h = w * 0.78;
  ctx.save();
  ctx.translate(x, y);
  if (kart.spin > 0) {
    const squash = Math.cos((1.15 - kart.spin) * 11);
    ctx.scale(Math.max(0.25, Math.abs(squash)) * Math.sign(squash || 1), 1);
  } else if (steer) {
    ctx.rotate(steer * 0.05);
  }

  // Shadow.
  ctx.fillStyle = "rgba(10,6,30,0.4)";
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.02, w * 0.52, h * 0.10, 0, 0, 6.29);
  ctx.fill();

  // Boost flames.
  if (kart.boost > 0) {
    for (const side of [-1, 1]) {
      const flick = 0.75 + Math.sin(time * 42 + side * 2) * 0.3;
      const fx = side * w * 0.24;
      const fy = -h * 0.16;
      const grad = ctx.createLinearGradient(fx, fy, fx, fy + h * 0.72 * flick);
      grad.addColorStop(0, "#fff3b0");
      grad.addColorStop(0.45, "#ff9e64");
      grad.addColorStop(1, "rgba(255,80,80,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.075, fy);
      ctx.lineTo(fx + w * 0.075, fy);
      ctx.lineTo(fx + steer * w * 0.05, fy + h * 0.72 * flick);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Rear wheels.
  for (const side of [-1, 1]) {
    const wx = side * w * 0.40;
    ctx.fillStyle = "#191426";
    roundRect(ctx, wx - w * 0.13, -h * 0.42, w * 0.26, h * 0.42, w * 0.08);
    ctx.fill();
    ctx.fillStyle = "#3d3654";
    roundRect(ctx, wx - w * 0.13, -h * 0.42, w * 0.26, h * 0.10, w * 0.05);
    ctx.fill();
    ctx.fillStyle = "#ffe9c9";
    ctx.beginPath();
    ctx.arc(wx, -h * 0.20, w * 0.055, 0, 6.29);
    ctx.fill();
  }

  // Body shell.
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.72, 0, 0);
  bodyGrad.addColorStop(0, kart.body);
  bodyGrad.addColorStop(1, kart.trim);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.44, -h * 0.06);
  ctx.quadraticCurveTo(-w * 0.47, -h * 0.48, -w * 0.30, -h * 0.58);
  ctx.lineTo(w * 0.30, -h * 0.58);
  ctx.quadraticCurveTo(w * 0.47, -h * 0.48, w * 0.44, -h * 0.06);
  ctx.quadraticCurveTo(0, h * 0.05, -w * 0.44, -h * 0.06);
  ctx.fill();
  // Trim stripe + number plate.
  ctx.fillStyle = kart.trim;
  ctx.fillRect(-w * 0.44, -h * 0.30, w * 0.88, h * 0.07);
  ctx.fillStyle = "#fff6e0";
  roundRect(ctx, -w * 0.14, -h * 0.52, w * 0.28, h * 0.30, w * 0.04);
  ctx.fill();
  ctx.fillStyle = "#241847";
  ctx.font = `900 ${h * 0.24}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(kart.index + 1), 0, -h * 0.36);
  // Exhausts.
  ctx.fillStyle = "#8d86a8";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * w * 0.20, -h * 0.13, w * 0.045, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = "#241847";
    ctx.beginPath();
    ctx.arc(side * w * 0.20, -h * 0.13, w * 0.026, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = "#8d86a8";
  }

  // Spoiler.
  ctx.fillStyle = kart.trim;
  ctx.fillRect(-w * 0.30, -h * 0.86, w * 0.07, h * 0.30);
  ctx.fillRect(w * 0.23, -h * 0.86, w * 0.07, h * 0.30);
  const wingGrad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  wingGrad.addColorStop(0, kart.trim);
  wingGrad.addColorStop(0.5, kart.body);
  wingGrad.addColorStop(1, kart.trim);
  ctx.fillStyle = wingGrad;
  roundRect(ctx, -w * 0.52, -h * 0.99, w * 1.04, h * 0.15, h * 0.06);
  ctx.fill();
  ctx.fillStyle = "rgba(255,246,224,0.95)";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * w * 0.40, -h * 0.915, h * 0.045, 0, 6.29);
    ctx.fill();
  }

  // Driver: suit, arms to the wheel, helmet with a stripe.
  ctx.fillStyle = kart.trim;
  roundRect(ctx, -w * 0.17, -h * 0.78, w * 0.34, h * 0.34, w * 0.10);
  ctx.fill();
  ctx.fillStyle = kart.body;
  ctx.fillRect(-w * 0.17, -h * 0.66, w * 0.34, h * 0.09);
  ctx.strokeStyle = kart.trim;
  ctx.lineWidth = w * 0.085;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * w * 0.15, -h * 0.70);
    ctx.lineTo(side * w * 0.30, -h * 0.52);
    ctx.stroke();
  }
  const helmetGrad = ctx.createRadialGradient(-w * 0.06, -h * 1.02, w * 0.04, 0, -h * 0.92, w * 0.24);
  helmetGrad.addColorStop(0, kart.helmet);
  helmetGrad.addColorStop(0.55, kart.helmet);
  helmetGrad.addColorStop(1, kart.trim);
  ctx.fillStyle = helmetGrad;
  ctx.beginPath();
  ctx.arc(0, -h * 0.92, w * 0.185, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = kart.body;
  ctx.fillRect(-w * 0.04, -h * 1.105, w * 0.08, h * 0.27);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-w * 0.08, -h * 1.0, w * 0.05, h * 0.07, -0.5, 0, 6.29);
  ctx.fill();

  // Lantern shield bubble.
  if (kart.shield > 0) {
    ctx.strokeStyle = "rgba(77,208,196,0.9)";
    ctx.lineWidth = Math.max(2, w * 0.02);
    ctx.fillStyle = "rgba(77,208,196,0.13)";
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.55, w * 0.62, h * 0.72, 0, 0, 6.29);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  if (showName && w > 46) {
    const label = place ? `${place} ${kart.name}` : kart.name;
    ctx.font = `800 ${clamp(w * 0.16, 11, 22)}px "Trebuchet MS", sans-serif`;
    const tw = ctx.measureText(label).width + 16;
    ctx.fillStyle = "rgba(20,14,46,0.72)";
    roundRect(ctx, x - tw / 2, y - h * 1.42, tw, clamp(w * 0.24, 18, 30), 9);
    ctx.fill();
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.arc(x - tw / 2 + 11, y - h * 1.42 + clamp(w * 0.24, 18, 30) / 2, 5, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = "#fff6e0";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + 6, y - h * 1.42 + clamp(w * 0.24, 18, 30) / 2 + 1);
  }
}

// ---- whole frame --------------------------------------------------------

export function renderRace(ctx, game) {
  const { track, player, karts, peels, time } = game;
  // Normalise the camera into [0, track.length): the grid sits at
  // negative z behind the arch, and the loop wrap maths needs this.
  const cameraZ = ((player.z % track.length) + track.length) % track.length;
  const baseSegment = track.segmentAt(cameraZ);
  const basePercent = (cameraZ % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const playerSegment = track.segmentAt(player.z + PLAYER_Z);
  const playerPercent = (((player.z + PLAYER_Z) % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH / SEGMENT_LENGTH;
  const playerY = lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);
  const maxY = VIEW.height;

  game.skyShift = (game.skyShift || 0);
  drawSky(ctx, game.skyShift, game.hillShift || 0, time);
  const groundGrad = ctx.createLinearGradient(0, VIEW.height * 0.5, 0, VIEW.height);
  groundGrad.addColorStop(0, PALETTE.groundB);
  groundGrad.addColorStop(1, "#122e2a");
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, VIEW.height * 0.5, VIEW.width, VIEW.height * 0.5);

  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  let clipY = maxY;
  const drawn = [];

  for (let n = 0; n < VIEW.drawDistance; n++) {
    const seg = track.segments[(baseSegment.index + n) % track.segments.length];
    seg.looped = seg.index < baseSegment.index;
    const fogT = n / VIEW.drawDistance;
    seg.fog = clamp(1 - Math.exp(-(fogT * fogT) * VIEW.fogDensity), 0, 0.92);
    seg.clip = clipY;

    const camZ = cameraZ - (seg.looped ? track.length : 0);
    project(seg.p1, player.offset * ROAD_WIDTH - x, playerY + VIEW.cameraHeight, camZ);
    project(seg.p2, player.offset * ROAD_WIDTH - x - dx, playerY + VIEW.cameraHeight, camZ);

    x += dx;
    dx += seg.curve;

    if (seg.p1.camera.z <= VIEW.cameraDepth || seg.p2.screen.y >= seg.p1.screen.y) {
      continue;
    }
    if (seg.p2.screen.y >= clipY) {
      drawn.push(seg);
      continue;
    }
    drawSegment(ctx, seg, time);
    drawn.push(seg);
    clipY = seg.p1.screen.y;
  }

  // Sprites, boxes, peels and rival karts, far to near.
  const placeOf = new Map(game.order.map((k, i) => [k.index, i + 1]));
  for (let n = drawn.length - 1; n >= 0; n--) {
    const seg = drawn[n];
    const p = seg.p1.screen;
    for (const sprite of seg.sprites) {
      // Overhead dressing would fill the screen as you pass under it.
      if (p.w > 620 && (sprite.kind === "banner" || sprite.kind === "arch")) continue;
      const sx = p.x + sprite.offset * p.w;
      const scaleW = p.w;
      if (sprite.kind === "lantern") drawLantern(ctx, sx, p.y, scaleW * 0.16, sprite.color, time, seg.index);
      else if (sprite.kind === "stall") drawStall(ctx, sx, p.y, scaleW * 0.55, sprite.color);
      else if (sprite.kind === "tree") drawTree(ctx, sx, p.y, scaleW * 0.5, sprite.color);
      else if (sprite.kind === "cone") {
        ctx.fillStyle = sprite.color;
        ctx.beginPath();
        ctx.moveTo(sx - scaleW * 0.05, p.y);
        ctx.lineTo(sx, p.y - scaleW * 0.16);
        ctx.lineTo(sx + scaleW * 0.05, p.y);
        ctx.fill();
      } else if (sprite.kind === "banner") drawBanner(ctx, seg, sprite.color, time);
      else if (sprite.kind === "arch") drawArch(ctx, seg, time);
    }
    for (const box of seg.boxes) {
      if (box.taken > 0 || p.w > 1500) continue;
      drawItemBox(ctx, p.x + box.offset * p.w, p.y, Math.max(8, p.w * 0.20), time, seg.index + box.offset * 4);
    }
    for (const peel of peels) {
      if (track.segmentAt(peel.z).index === seg.index) {
        drawPeel(ctx, p.x + peel.offset * p.w, p.y, Math.max(6, p.w * 0.16));
      }
    }
    for (const kart of karts) {
      if (kart.isPlayer) continue;
      if (track.segmentAt(kart.z).index !== seg.index) continue;
      const kartW = p.w * 0.32;
      const kartX = p.x + kart.offset * p.w;
      if (kartX < -kartW || kartX > VIEW.width + kartW) continue;
      drawKart(ctx, kart, kartX, p.y + 2, kartW, {
        time,
        showName: true,
        place: placeOf.get(kart.index),
      });
    }
  }

  // Drift smoke + speed streaks behind the player.
  const speedRatio = clamp(player.speed / 11800, 0, 1.35);
  if (game.drifting && player.speed > 3000) {
    for (let i = 0; i < 7; i++) {
      const px = VIEW.width / 2 + (i - 3) * 34 + Math.sin(time * 30 + i) * 12;
      ctx.fillStyle = `rgba(255,246,224,${0.20 - i * 0.02})`;
      ctx.beginPath();
      ctx.arc(px, VIEW.height - 52 - i * 7, 20 + i * 6, 0, 6.29);
      ctx.fill();
    }
  }
  if (player.boost > 0) {
    ctx.strokeStyle = "rgba(255,240,200,0.55)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * 6.29 + time * 2;
      const r1 = 300 + (i % 3) * 70;
      ctx.beginPath();
      ctx.moveTo(VIEW.width / 2 + Math.cos(angle) * r1, VIEW.height / 2 + Math.sin(angle) * r1 * 0.55);
      ctx.lineTo(VIEW.width / 2 + Math.cos(angle) * (r1 + 90), VIEW.height / 2 + Math.sin(angle) * (r1 + 90) * 0.55);
      ctx.stroke();
    }
  }

  // The player's own kart, big in the foreground.
  const bounce = Math.sin(time * 26) * speedRatio * 2.2;
  const playerX = VIEW.width / 2 + game.steerVisual * 26;
  drawKart(ctx, player, playerX, VIEW.height - 20 + bounce, 312, {
    steer: game.steerVisual,
    time,
  });

  // Warm vignette to seat the frame.
  const vig = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42, VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.95);
  vig.addColorStop(0, "rgba(20,10,40,0)");
  vig.addColorStop(1, "rgba(20,10,40,0.42)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}
