// Stadion auf Canvas: Schütze, Torwart, Ball mit Flugbahn, nachgebendes Netz,
// Publikum, Kamera und Konfetti. Alles hängt an einer einzigen Uhr (Sekunden
// seit dem Schussbefehl), darum lässt sich jeder Moment einzeln zeichnen.

const NIGHT = "#1d1238";
const GOAL = { left: 170, right: 630, top: 60, line: 262 };
const SPOT = { x: 400, y: 392 };
const VIEW = { w: 520, h: 395, cx: 400, bottom: 440 };
const KICK = 0.62; // Fußkontakt

// Je Stufe: Ziel, Flugzeit, Kurve (seitlich), Höhe des Bogens, Sprung des Torwarts.
const SHOTS = [
  { x: 452, y: 246, flight: 0.85, bend: 0, lift: 0, dive: -1, reach: 0.75, shake: 1, confetti: 0, jump: 0.35 },
  { x: 262, y: 236, flight: 0.62, bend: 0, lift: 4, dive: -1, reach: 0.8, shake: 2, confetti: 0, jump: 0.5 },
  { x: 548, y: 158, flight: 0.55, bend: -12, lift: 26, dive: -1, reach: 0.85, shake: 4, confetti: 30, jump: 0.7 },
  { x: 214, y: 104, flight: 0.82, bend: 95, lift: 62, dive: -1, reach: 0.5, shake: 5, confetti: 70, jump: 0.9 },
  { x: 604, y: 84, flight: 0.98, bend: -215, lift: 46, dive: 1, reach: 0.5, shake: 8, confetti: 150, jump: 1.15 },
];
const OVER = { x: 505, y: -70, flight: 0.75, bend: 0, lift: 0, dive: 1, reach: 0.3, shake: 0, confetti: 0, jump: 0 };

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const span = (t, a, b) => clamp((t - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const out = (t) => 1 - (1 - t) ** 3;
const noise = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

const calm = matchMedia("(prefers-reduced-motion: reduce)");
let canvas, ctx, shot = null, startedAt = 0, frame = 0, done = null, bits = [];
let size = { w: 0, h: 0, dpr: 1 };

const landing = (s) => KICK + s.flight;
const length = (s) => landing(s) + (s === OVER ? 0.45 : s.jump > 1 ? 1.35 : 0.9);

/** Ballposition; nach dem Einschlag fällt er aus dem Netz und springt aus. */
export function ballAt(s, t) {
  if (!s || t < KICK) return { x: SPOT.x, y: SPOT.y, r: 22, spin: 0, ground: SPOT.y + 21 };
  const p = clamp((t - KICK) / s.flight);
  const depth = 1 - (1 - p) ** 1.5; // wird mit der Entfernung scheinbar langsamer
  const arc = Math.sin(Math.PI * p);
  const ball = {
    x: mix(SPOT.x, s.x, depth) + s.bend * arc * (1 - p * 0.35),
    y: mix(SPOT.y, s.y, depth) - s.lift * arc,
    r: mix(22, s === OVER ? 9 : 14, depth),
    spin: (t - KICK) * (s.bend ? 17 : 11) * (s.x < 400 ? -1 : 1),
    ground: mix(SPOT.y + 21, 258, depth),
  };
  const after = t - KICK - s.flight;
  if (after > 0 && s === OVER) {
    ball.y -= after * 260;
    ball.x += after * 60;
    ball.r = Math.max(4, 8 - after * 6);
  } else if (after > 0.12) {
    const drop = Math.max(0, 250 - s.y);
    const fall = after - 0.12;
    const hit = Math.sqrt(drop / 420) || 0.001;
    const bounce = Math.max(0, fall - hit);
    const height = fall < hit ? drop - 420 * fall * fall : Math.abs(Math.sin(bounce * 9)) * 16 * Math.exp(-bounce * 4);
    ball.y = 250 - height;
    ball.x += (s.x > 400 ? -1 : 1) * Math.min(fall, 0.9) * 14;
    ball.spin = (landing(s) - KICK) * 14 + fall * 3;
  }
  return ball;
}

function limb(points, width, color) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}
function disc(x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawCrowd(left, right, top, now, t) {
  const shirts = ["#3a2a66", "#43307a", "#33245c", "#4b3789", "#ff7a1a", "#ffd23f"];
  const cheer = shot && shot !== OVER ? shot.jump * smooth(span(t, landing(shot), landing(shot) + 0.18)) : 0;
  const tense = shot ? smooth(span(t, 0, KICK)) * 0.12 : 0;
  const rows = Math.ceil((205 - top) / 21);
  for (let row = rows; row >= 0; row--) {
    const y = 210 - row * 21;
    ctx.globalAlpha = clamp(1 - row * 0.055, 0.3);
    const from = Math.floor(left / 23) - 1;
    for (let i = from; i * 23 < right + 23; i++) {
      const id = i * 31 + row * 97;
      const n = noise(id);
      const x = i * 23 + (row % 2) * 11 + n * 5;
      const wave = Math.abs(Math.sin(now * (6 + n * 4) + n * 20));
      const bob = Math.sin(now * 1.6 + n * 9) * 0.8 - wave * 13 * cheer - tense * 12;
      const color = shirts[n > 0.95 ? 5 : n > 0.88 ? 4 : Math.floor(n * 4)];
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x - 8, y + bob, 16, 24, 6);
      ctx.fill();
      if (cheer > 0.3 && noise(id + 5) < cheer * 0.75) limb([[x - 7, y + 5 + bob], [x - 10, y - 11 + bob], [x, y + 6 + bob], [x + 10, y - 11 + bob], [x + 7, y + 5 + bob]], 3, color);
      disc(x, y - 4 + bob, 5.5, noise(id + 2) > 0.5 ? "#8a5f56" : "#6b463f");
    }
  }
  ctx.globalAlpha = 1;
}

function drawPitch(left, right, bottom) {
  ctx.fillStyle = "#ffb26b";
  ctx.fillRect(left, 222, right - left, 40);
  ctx.fillStyle = NIGHT;
  ctx.font = '800 28px "Avenir Next Condensed","Roboto Condensed","Arial Narrow",sans-serif';
  ctx.textAlign = "center";
  for (let x = 220 - 360 * 8; x < right + 200; x += 360) if (x > left - 200) ctx.fillText("Außenrist", x, 252);
  const edges = [262, 290, 326, 372, bottom + 2];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? "#17834a" : "#14723f";
    ctx.fillRect(left, edges[i], right - left, edges[i + 1] - edges[i]);
  }
  limb([[left, 262], [right, 262]], 4, "#fff");
  limb([[78, 262], [-40, 372], [840, 372], [722, 262]], 4, "#fff");
  ctx.beginPath();
  ctx.ellipse(SPOT.x, SPOT.y + 21, 8, 3, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
}

// Das Netz beult sich an der Einschlagstelle aus und schwingt gedämpft nach.
function drawNet(t) {
  const hit = shot && shot !== OVER ? t - landing(shot) : -1;
  const power = hit < 0 ? 0 : (12 + shot.shake * 2.6) * Math.exp(-hit * 4.2) * Math.cos(hit * 15) * clamp(hit * 22);
  const point = (x, y) => {
    if (!power) return [x, y];
    const dx = x - shot.x, dy = y - shot.y;
    const edge = clamp(Math.min(x - GOAL.left, GOAL.right - x, y - GOAL.top) / 26);
    const pull = Math.exp(-(dx * dx + dy * dy) / 5200) * power * edge;
    const ripple = Math.sin(Math.hypot(dx, dy) / 17 - hit * 17) * power * 0.13 * edge;
    return [x + dx * pull * 0.017 + ripple, y + dy * pull * 0.017 - pull * 0.55 + ripple];
  };
  ctx.beginPath();
  for (let x = GOAL.left; x <= GOAL.right; x += 20) {
    for (let y = GOAL.top; y <= GOAL.line; y += 10) ctx[y === GOAL.top ? "moveTo" : "lineTo"](...point(x, y));
  }
  for (let y = GOAL.top + 20; y < GOAL.line; y += 20) {
    for (let x = GOAL.left; x <= GOAL.right; x += 10) ctx[x === GOAL.left ? "moveTo" : "lineTo"](...point(x, y));
  }
  ctx.strokeStyle = "rgba(255,255,255,.5)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawKeeper(now, t) {
  const s = shot;
  const leap = s ? out(span(t, KICK + 0.16, KICK + 0.16 + Math.max(0.42, s.flight * 0.62))) : 0;
  const set = s ? smooth(span(t, 0.1, KICK)) : 0;
  const land = s ? smooth(span(t, landing(s) + 0.05, landing(s) + 0.4)) : 0;
  const sway = s ? Math.sin(t * 17) * 4 * set * (1 - leap) : Math.sin(now * 1.7) * 7;
  const crouch = 5 + Math.sin(now * 3.4) * 1.5 + set * 9;
  const dir = s ? s.dive : 1;
  const reach = s ? s.reach : 0;
  const high = s && s.y < 180 ? 1 : 0.25;

  ctx.fillStyle = "rgba(8,48,27,.55)";
  ctx.beginPath();
  ctx.ellipse(400 + sway + dir * leap * 105 * reach, 266, 30 + leap * 24, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  const up = Math.sin(Math.PI * clamp(leap * 0.55 + land * 0.45)) * 52 * high * reach;
  ctx.translate(400 + sway + dir * leap * 92 * reach, 262 - up - leap * 14);
  ctx.rotate(dir * leap * mix(1.22 * Math.min(1, reach + 0.25), 1.42, land));
  const hip = -50 + crouch * (1 - leap);
  const push = leap * 13;
  limb([[-10, hip], [-17 - crouch * 0.5 * (1 - leap), hip / 2], [-15 - dir * push, 0]], 15, "#2c1d52");
  limb([[10, hip], [17 + crouch * 0.5 * (1 - leap), hip / 2], [15 - dir * push, 0]], 15, "#2c1d52");
  const chest = hip - 60;
  const idle = [44, chest + 48 - set * 12];
  const stretch = [18, chest - 62];
  for (const side of [-1, 1]) {
    const k = leap * (side === dir ? 1 : 0.86);
    const hx = side * mix(idle[0], stretch[0], k), hy = mix(idle[1], stretch[1], k);
    limb([[side * 24, chest + 12], [side * mix(41, 27, k), mix(chest + 32, chest - 24, k)], [hx, hy]], 14, "#ffd23f");
    disc(hx, hy, 9.5, "#fff");
  }
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath();
  ctx.roundRect(-32, chest, 64, 66, 15);
  ctx.fill();
  ctx.fillStyle = NIGHT;
  ctx.font = '800 27px "Avenir Next Condensed","Arial Narrow",sans-serif';
  ctx.fillText("1", 0, chest + 43);
  disc(0, chest - 19, 17, "#b9754a");
  ctx.beginPath();
  ctx.arc(0, chest - 21, 17.5, Math.PI, 0);
  ctx.fillStyle = "#2a1710";
  ctx.fill();
  ctx.restore();
}

function drawShooter(now, t) {
  // Kommt von links unten, holt aus, trifft und läuft in den Jubel.
  const run = smooth(span(t, 0.02, KICK - 0.1));
  const x = mix(268, 366, run), y = mix(432, 412, run);
  const stride = run > 0 && run < 1 ? Math.sin(run * Math.PI * 3.2) : 0;
  const back = smooth(span(t, KICK - 0.24, KICK - 0.09));
  const swing = smooth(span(t, KICK - 0.09, KICK + 0.12));
  const settle = smooth(span(t, KICK + 0.2, KICK + 0.55));
  const cheer = shot && shot !== OVER ? smooth(span(t, landing(shot) + 0.05, landing(shot) + 0.3)) : 0;
  const sad = shot === OVER ? smooth(span(t, landing(shot), landing(shot) + 0.3)) : 0;
  const hop = cheer * Math.abs(Math.sin((t - landing(shot ?? OVER)) * 8)) * 16 * (shot?.jump ?? 0);
  const breathe = Math.sin(now * 2.4) * 1.2;

  ctx.fillStyle = "rgba(8,48,27,.55)";
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 32, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(x, y - hop);
  ctx.rotate((run * (1 - settle)) * 0.12 - back * (1 - swing) * 0.16);
  const hip = -66, chest = -138 + breathe;
  const kick = (-34 * back) * (1 - swing) + 52 * swing * (1 - settle);
  const raise = 30 * swing * (1 - settle) + 16 * back * (1 - swing);
  const shin = "#ff7a1a", skin = "#8d5638";
  limb([[-10, hip], [-13 - stride * 13, -34]], 19, skin);
  limb([[-13 - stride * 13, -34], [-13 - stride * 26, -3 - Math.max(0, stride) * 12]], 16, shin);
  limb([[10, hip], [12 + stride * 13 + kick * 0.45, -34 - raise * 0.4]], 19, skin);
  limb([[12 + stride * 13 + kick * 0.45, -34 - raise * 0.4], [12 + stride * 26 + kick, -3 - raise - Math.max(0, -stride) * 12]], 16, shin);
  ctx.fillStyle = NIGHT;
  ctx.beginPath();
  ctx.roundRect(-27, hip - 14, 54, 32, 8);
  ctx.fill();
  const spread = back * (1 - settle);
  for (const side of [-1, 1]) {
    const down = [side * (38 + spread * 24), -78 - spread * 26 + side * stride * 12];
    const up = [side * 50, chest - 50];
    const head = [side * 13, chest - 26];
    const target = cheer ? up : head;
    const k = Math.max(cheer, sad);
    const hx = mix(down[0], target[0], k), hy = mix(down[1], target[1], k);
    limb([[side * 26, chest + 13], [side * mix(38, 45, k), mix(chest + 38, chest - 4, k)], [hx, hy]], 14, skin);
    limb([[side * 26, chest + 13], [side * mix(33, 38, k), mix(chest + 26, chest + 4, k)]], 18, "#fff");
  }
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.roundRect(-33, chest, 66, 72, 15);
  ctx.fill();
  ctx.fillStyle = NIGHT;
  ctx.font = '800 34px "Avenir Next Condensed","Arial Narrow",sans-serif';
  ctx.fillText("7", 0, chest + 49);
  disc(0, chest - 19 + sad * 5, 18, "#2a1710"); // von hinten: Haare
  ctx.fillStyle = skin;
  ctx.fillRect(-7, chest - 5, 14, 8);
  ctx.restore();
}

function drawBall(t) {
  const b = ballAt(shot, t);
  if (!shot || t < landing(shot) || shot !== OVER) {
    ctx.fillStyle = `rgba(8,48,27,${clamp(0.6 - (b.ground - b.y) / 420, 0.12)})`;
    ctx.beginPath();
    ctx.ellipse(b.x, Math.max(b.ground, 262), b.r, b.r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (shot && t > KICK && t < landing(shot) + 0.12) {
    for (let i = 13; i > 0; i--) {
      const p = ballAt(shot, Math.max(KICK, Math.min(t, landing(shot)) - i * 0.017));
      ctx.globalAlpha = 0.5 * (1 - i / 14);
      disc(p.x, p.y, p.r * (1 - i * 0.05), "#ffb26b");
    }
    ctx.globalAlpha = 1;
  }
  ctx.save();
  ctx.translate(b.x, b.y);
  const squash = shot ? Math.sin(Math.PI * span(t, KICK, KICK + 0.09)) * 0.24 : 0;
  ctx.scale(1 + squash, 1 - squash);
  ctx.beginPath();
  ctx.arc(0, 0, b.r, 0, Math.PI * 2);
  ctx.fillStyle = "#ff7a1a";
  ctx.fill();
  ctx.clip();
  ctx.rotate(b.spin);
  ctx.fillStyle = ctx.strokeStyle = NIGHT;
  ctx.lineWidth = b.r * 0.11;
  const patch = (cx, cy, r, turn) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) ctx.lineTo(cx + Math.cos(turn + i * 1.2566) * r, cy + Math.sin(turn + i * 1.2566) * r);
    ctx.fill();
  };
  patch(0, 0, b.r * 0.42, -Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + i * 1.2566;
    limb([[0, 0], [Math.cos(a) * b.r * 0.8, Math.sin(a) * b.r * 0.8]], b.r * 0.11, NIGHT);
    patch(Math.cos(a) * b.r, Math.sin(a) * b.r, b.r * 0.36, a);
  }
  ctx.restore();
  if (shot && t > KICK) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawBits(t) {
  if (!shot || t < landing(shot)) return;
  const age = t - landing(shot);
  for (const b of bits) {
    const x = b.x + b.vx * (1 - Math.exp(-age * 2)) + Math.sin(age * b.w + b.w) * 7;
    const y = b.y + b.vy * (1 - Math.exp(-age * 2)) + 95 * age * age;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(age * b.w);
    ctx.scale(1, Math.cos(age * b.w * 1.7));
    ctx.fillStyle = b.color;
    ctx.fillRect(-4, -2.5, 8, 5);
    ctx.restore();
  }
}

function draw(now) {
  const t = shot ? now - startedAt : 0;
  const scale = Math.min(size.w / VIEW.w, size.h / VIEW.h);
  ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
  ctx.clearRect(0, 0, size.w, size.h);
  ctx.translate(size.w / 2, size.h);
  ctx.scale(scale, scale);
  ctx.translate(-VIEW.cx, -VIEW.bottom);

  // Kamera: fährt heran und wackelt beim Einschlag.
  if (shot) {
    const zoom = 1 + 0.11 * smooth(span(t, KICK, landing(shot))) * (shot === OVER ? 0.3 : 1);
    const age = t - landing(shot);
    const shake = age > 0 ? shot.shake * Math.exp(-age * 7) : 0;
    const fx = 400, fy = 110; // mittig, sonst rutscht auf dem Handy ein Pfosten aus dem Bild
    ctx.translate(fx + Math.sin(t * 91) * shake, fy + Math.cos(t * 77) * shake);
    ctx.scale(zoom, zoom);
    ctx.translate(-fx, -fy);
  }
  const half = size.w / scale / 2 + 40;
  const left = VIEW.cx - half, right = VIEW.cx + half, top = VIEW.bottom - size.h / scale - 20;
  ctx.lineCap = ctx.lineJoin = "round";
  drawCrowd(left, right, top, now, t);
  // Im Flug wird es auf der Tribüne dunkel, damit der Ball leuchtet.
  if (shot) {
    const dim = smooth(span(t, KICK - 0.2, KICK + 0.15)) * (1 - 0.75 * smooth(span(t, landing(shot) + 0.1, landing(shot) + 0.5)));
    ctx.fillStyle = `rgba(29,18,56,${0.68 * dim})`;
    ctx.fillRect(left, top - 60, right - left, 300 - top);
  }
  drawPitch(left, right, VIEW.bottom + 60);
  const inside = shot && shot !== OVER && t > landing(shot);
  if (inside) drawBall(t);
  drawNet(t);
  limb([[GOAL.left, 264], [GOAL.left, GOAL.top], [GOAL.right, GOAL.top], [GOAL.right, 264]], 9, "#fff");
  const far = shot && t > KICK + shot.flight * 0.8;
  if (!inside && far) drawBall(t);
  drawKeeper(now, t);
  if (!far) drawBall(t);
  drawShooter(now, t);
  drawBits(t);
  // Oberkante weich in den Hintergrund auslaufen lassen.
  ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
  const depth = Math.max(8, Math.min(110, size.h - (VIEW.bottom - GOAL.top + 12) * scale));
  const fade = ctx.createLinearGradient(0, 0, 0, depth);
  fade.addColorStop(0, NIGHT);
  fade.addColorStop(1, "rgba(29,18,56,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, size.w, depth);
  if (shot && t >= length(shot)) finish();
}

function finish() {
  const resolve = done;
  done = null;
  resolve?.();
}

const seconds = () => performance.now() / 1000;
function loop() {
  draw(seconds());
  // Wer weniger Bewegung möchte, bekommt nur einzelne Standbilder.
  frame = calm.matches ? 0 : requestAnimationFrame(loop);
}

export function drawScene(element) {
  canvas = element;
  ctx = canvas.getContext("2d");
  new ResizeObserver(() => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    size = { w: canvas.clientWidth, h: canvas.clientHeight, dpr };
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    draw(calm.matches && shot ? startedAt + length(shot) : seconds());
  }).observe(canvas);
  calm.addEventListener("change", () => { if (!frame) loop(); });
  loop();
}

/** Spielt den Schuss ab. tier -1 bedeutet: drüber. */
export function shoot(tier) {
  shot = tier < 0 ? OVER : SHOTS[tier];
  startedAt = seconds();
  const colors = ["#ff7a1a", "#ffd23f", "#fff", "#8f6ff0"];
  bits = Array.from({ length: shot.confetti }, (_, i) => ({
    x: i % 2 ? 150 : 650, y: 215,
    vx: (i % 2 ? 1 : -1) * (Math.random() * 330 - 50), vy: -130 - Math.random() * 230,
    w: 3 + Math.random() * 6, color: colors[i % 4],
  }));
  if (calm.matches) {
    startedAt -= length(shot);
    bits = [];
    draw(seconds());
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    done = resolve;
    // Ein Tab im Hintergrund zeichnet nicht, das Spiel soll trotzdem weitergehen.
    setTimeout(() => { if (done === resolve) finish(); }, length(shot) * 1000 + 500);
  });
}

/** Springt ans Ende des laufenden Schusses. */
export function skipShot() {
  if (!done) return;
  startedAt = Math.min(startedAt, seconds() - length(shot));
  finish();
}

export function resetScene() {
  finish();
  shot = null;
  bits = [];
  if (calm.matches) draw(seconds());
}
