/** 米可字标、双 i 表情和云层动效。坐标与设计样稿一致，时间单位为秒。 */
export const scenes = ["sky", "sunset", "night"] as const;
export type Scene = (typeof scenes)[number];
export const inks = { sky: "#292721", sunset: "#392720", night: "#fffaf0" } as const;
export const gestures = { sky: "catch", sunset: "love", night: "cool" } as const;
export type Gesture = "intro" | "listen" | "idle" | (typeof gestures)[Scene];
/** 鼠标方向、双 i 悬停幅度和最近一次输入的强度。 */
type Look = { x?: number; y?: number; hover?: number; typing?: number };
type Pose = ReturnType<typeof poseAt> & { /** 双爪遮眼的进度，0 到 1 */ cover?: number };
type Palette = ReturnType<typeof paletteFor>;

const tau = Math.PI * 2;
const { sin, cos, exp, max, min } = Math;
const clamp = (n: number) => min(1, max(0, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function smooth(a: number, b: number, t: number) {
  const v = clamp((t - a) / (b - a));
  return v * v * (3 - 2 * v);
}
function pulse(t: number, middle: number, sigma: number) {
  return exp(-(((t - middle) / sigma) ** 2));
}
function ellipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string | CanvasGradient,
  angle = 0,
) {
  if (w <= 0 || h <= 0) return;
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, angle, 0, tau);
  ctx.fillStyle = fill;
  ctx.fill();
}
function flare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  angle = 0,
) {
  if (size < 0.2) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size * 0.87, size);
  ctx.beginPath();
  ctx.moveTo(0, -1);
  for (let p = 0; p < 4; p++) {
    ctx.bezierCurveTo(0.14, -0.2, 0.2, -0.14, 1, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}
export function gradient(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stops: [number, string][],
) {
  const paint = ctx.createLinearGradient(x1, y1, x2, y2);
  stops.forEach(([at, color]) => paint.addColorStop(at, color));
  return paint;
}

const markBox = { width: 500, height: 244, originX: 231, baselineY: 166 };
const coral = "#ff673f";
const span = (t: number, a: number, b: number, c: number, d: number) =>
  smooth(a, b, t) * (1 - smooth(c, d, t));

function stroke(ctx: CanvasRenderingContext2D, color: string, width: number) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}
function capsule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  color: string,
) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  stroke(ctx, color, width);
}
function starTick(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  twist = 0,
) {
  flare(ctx, x, y, size, color, twist);
  flare(ctx, x, y, size * 0.53, "#fff9df", twist);
}

// 以两根 i 为原点。它们变宽时，m 和 qo 各自让出一小段空间。
function drawM(ctx: CanvasRenderingContext2D, ink: string, space: number, kick: number) {
  ctx.save();
  ctx.translate(-85 - space, 31);
  ctx.rotate(-0.067 * kick);
  ctx.scale(1 + 0.023 * kick, 1 - 0.089 * kick);
  ctx.translate(0, -31);
  ctx.beginPath();
  ctx.moveTo(-42, 22);
  ctx.lineTo(-42, -21.5);
  for (const x of [-42, 0]) {
    ctx.moveTo(x, 1.5);
    ctx.bezierCurveTo(x, -27, x + 42, -32, x + 42, 0);
    ctx.lineTo(x + 42, 22);
  }
  stroke(ctx, ink, 18.6);
  ctx.restore();
}
function roundLetter(
  ctx: CanvasRenderingContext2D,
  x: number,
  ink: string,
  isQ: boolean,
  squash: number,
  jump: number,
  lean: number,
) {
  ctx.save();
  ctx.translate(x, 31 - jump);
  ctx.rotate(lean);
  ctx.scale(1 + 0.1 * squash, 1 - 0.17 * squash);
  ctx.translate(0, -31);
  ctx.beginPath();
  ctx.ellipse(0, 0, 23.1, 22.8, 0, 0, tau);
  if (isQ) {
    ctx.moveTo(23, -21);
    ctx.lineTo(23, 44);
    ctx.quadraticCurveTo(23, 49, 25, 51);
  }
  stroke(ctx, ink, 18.7);
  ctx.restore();
}
function heart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  tilt: number,
) {
  if (r < 0.05) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(r / 10, r / 10);
  ctx.beginPath();
  ctx.moveTo(0, 9);
  ctx.bezierCurveTo(-21, -5, -5, -15, 0, -6);
  ctx.bezierCurveTo(5, -15, 21, -5, 0, 9);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}
function playButton(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rotation: number,
  roundness: number,
  accent: string,
) {
  if (r < 0.05) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  const corner = r * (0.31 + 0.69 * clamp(roundness));
  const arm = r - corner;
  if (arm < 0.05) {
    ellipse(ctx, 0, 0, r, r, accent);
    ellipse(ctx, -0.27 * r, -0.37 * r, 0.24 * r, 0.15 * r, "#ffffffbd", -0.55);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(arm, 0);
  ctx.lineTo(-arm * 0.72, -arm * 0.96);
  ctx.lineTo(-arm * 0.72, arm * 0.96);
  ctx.closePath();
  ctx.fillStyle = accent;
  ctx.fill();
  stroke(ctx, accent, 2 * corner);
  if (roundness > 0.3) ellipse(ctx, -0.27 * r, -0.37 * r, 0.24 * r, 0.15 * r, "#ffffffbd", -0.55);
  ctx.restore();
}

// 两根竖笔从下往上收。耳根保留字标原有的笔宽，耳尖稍晚半拍才跟上。
function ears(ctx: CanvasRenderingContext2D, pose: Pose, palette: Palette) {
  const { reveal, impact, tilt, flop, typing, nod, listen } = pose;
  for (const side of [-1, 1]) {
    const right = side === 1;
    const bend = right ? flop : 0;
    const root = side * 15;
    const tipX =
      root +
      reveal * (side * (4 + 14 * impact + 12 * typing + 3 * listen) + tilt * 10 + side * 12 * bend);
    const tipY =
      mix(-22, -59 + side * 3.7, reveal) +
      reveal * (15 * impact + 11 * typing + 16 * bend + side * nod);
    const middleX = (root + tipX) / 2 + reveal * side * (1.2 - 9 * bend);
    const middleY = (tipY - 10) * 0.5 - 23 * bend;
    ctx.beginPath();
    ctx.moveTo(root, mix(22, -7, reveal));
    ctx.quadraticCurveTo(middleX, middleY, tipX, tipY);
    stroke(ctx, palette.ink, 18.6 + reveal * 2.6);
    const inner = smooth(0.79, 1, reveal);
    if (inner > 0) {
      ctx.save();
      ctx.globalAlpha = inner;
      ctx.beginPath();
      ctx.moveTo(mix(root, tipX, 0.44), -28 + 2.2 * impact);
      ctx.quadraticCurveTo(middleX, middleY, tipX, tipY + 1.1);
      stroke(ctx, palette.inner, 5.35);
      ctx.restore();
    }
  }
}
function cheek(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  alpha: number,
  palette: Palette,
) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  for (const offset of [-2.3, 2.3]) {
    capsule(ctx, x + offset - 1, y + 1.6, x + offset + 1, y - 1.6, 2.1, palette.blush);
  }
  ctx.restore();
}
function drawEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: number,
  pose: Pose,
  palette: Palette,
) {
  const { reveal, blink, wink, impact, gazeX, gazeY, grin, heartEyes, typing } = pose;
  const opening = smooth(0.57, 0.81, reveal);
  const shut = clamp(max(blink, side === 1 ? wink : 0, impact, grin));
  const height = (1 - 0.91 * shut) * (1 - 0.16 * typing);
  const width = 9.55 - 1.35 * opening;
  const ry = (9.5 + 0.8 * opening) * height;
  const white = palette.eye;
  ctx.save();
  ctx.translate(x, y);
  if (heartEyes > 0.08) {
    ctx.globalAlpha = 1 - smooth(0.11, 0.46, heartEyes);
  }
  if (shut > 0.71 && opening > 0.8) {
    ctx.beginPath();
    if (impact > 0.5) {
      ctx.moveTo(-side * 3.3, 0);
      ctx.lineTo(side * 5.3, 4.4);
      ctx.moveTo(-side * 3.3, 0);
      ctx.lineTo(side * 5.3, -4.4);
    } else {
      ctx.moveTo(-6.3, 0.9);
      ctx.quadraticCurveTo(0, 0.9 - 9.5 * max(wink, grin), 6.3, 0.9);
    }
    stroke(ctx, white, 3.7);
  } else {
    ellipse(ctx, 0, 0, width, ry, palette.ink);
    ctx.save();
    ctx.globalAlpha *= opening;
    ellipse(ctx, 0, 0, width, ry, white);
    if (height > 0.3) {
      const px = gazeX * 3.4;
      const py = gazeY * 3.5 * height;
      ellipse(ctx, px, py, 4.37, 5.67 * height, palette.ink);
      ellipse(ctx, px - 1.4, py - 2.1 * height, 1.52, 1.52 * height, white);
    }
    ctx.restore();
  }
  if (heartEyes > 0.08) {
    ctx.globalAlpha = smooth(0.04, 0.46, heartEyes);
    heart(ctx, 0, 0, 10.35 * heartEyes, palette.heart, side * 0.075);
  }
  ctx.restore();
}
/** 从两颊下面抬起的短爪，全程跟着双 i 的偏转和视线移动。 */
function coverEyes(ctx: CanvasRenderingContext2D, amount: number, palette: Palette) {
  for (const side of [-1, 1]) {
    const lift = smooth(0, 1, amount);
    ctx.save();
    ctx.globalAlpha *= smooth(0, 0.35, amount);
    ctx.translate(side * (32 - 15 * lift), 32 - 35 * lift);
    ctx.rotate(side * (0.88 - 1.14 * lift));
    ctx.beginPath();
    ctx.moveTo(-13, 3);
    ctx.bezierCurveTo(-13, -8, -9, -14, -3, -14);
    ctx.bezierCurveTo(5, -17, 12, -10, 12, -2);
    ctx.lineTo(13, 13);
    ctx.bezierCurveTo(13, 29, -11, 29, -12, 15);
    ctx.closePath();
    ctx.fillStyle = palette.inner;
    ctx.fill();
    stroke(ctx, palette.ink, 3);
    for (const x of [-6, 0, 6]) {
      ellipse(ctx, x, x === 0 ? -8 : -5, 2.1, 2.7, palette.blush);
    }
    ellipse(ctx, 0, 4, 5.7, 4.8, palette.blush);
    ctx.restore();
  }
}

function drawShades(ctx: CanvasRenderingContext2D, pose: Pose, palette: Palette) {
  const { shades, shine } = pose;
  if (shades <= 0) return;
  ctx.save();
  ctx.translate(0, -42 * (1 - shades) + sin(shades * Math.PI) * 5);
  ctx.rotate(0.21 * (1 - shades));
  ctx.globalAlpha = clamp(shades * 1.3);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(15 * side, 0);
    ctx.beginPath();
    ctx.roundRect(-13, -10, 26, 19, [4, 4, 9, 9]);
    ctx.fillStyle = "#11152f";
    ctx.fill();
    stroke(ctx, palette.glass, 2.9);
    ctx.clip();
    const glint = -18 + 36 * shine;
    capsule(ctx, glint - 7, 10, glint + 6, -11, 5, "#bff8ffac");
    capsule(ctx, glint, 10, glint + 13, -11, 2, "#ffffffa0");
    ctx.restore();
  }
  capsule(ctx, -3, -7, 3, -7, 3, palette.glass);
  ctx.restore();
}

// i 的两个圆点直接变成眼睛。字形、表情共用坐标，变形过程没有切换贴图。
function drawDoubleI(ctx: CanvasRenderingContext2D, pose: Pose, palette: Palette) {
  const {
    reveal,
    lift,
    tilt,
    impact,
    bounce,
    grin,
    headturn,
    gazeX,
    gazeY,
    typing,
    heartEyes,
    shades,
  } = pose;
  ctx.save();
  ctx.translate(0, 31 - lift);
  ctx.rotate(tilt * 0.09 * reveal);
  const squash = 0.185 * impact + 0.085 * bounce;
  ctx.scale(1 + squash * 0.55, 1 - squash);
  ctx.translate(0, -31);
  ears(ctx, pose, palette);
  const fill = smooth(0.09, 0.91, reveal);
  if (fill > 0) {
    /** 两笔各从自己的圆头长成半边脸，回落时也逐渐分开，避免底部横线突然断开。 */
    const width = mix(18.6, 83, fill);
    const height = mix(18.6, 62, fill);
    const gap = 15 * (1 - fill);
    const bottom = mix(22 - 29 * reveal + 9.3 + 1.3 * reveal, 31, smooth(0, 0.4, fill));
    ctx.fillStyle = palette.ink;
    ctx.beginPath();
    for (const center of gap > 0 ? [-gap, gap] : [0]) {
      ctx.roundRect(center - width / 2, bottom - height, width, height, [
        height * 0.53,
        height * 0.53,
        height * 0.41,
        height * 0.41,
      ]);
    }
    ctx.fill();
  }
  const facial = smooth(0.64, 1, reveal);
  const lookX = (gazeX * 3.2 + headturn * 1.8) * facial;
  const lookY = (gazeY * 2.8 + typing * 1.9) * facial;
  for (const side of [-1, 1]) {
    const hop = side === 1 ? pose.hopRight : pose.hopLeft;
    const y = mix(-47, -3, smooth(0.27, 0.91, reveal)) - hop + lookY;
    drawEye(ctx, side * 15 + lookX, y, side, pose, palette);
  }
  if (facial > 0) {
    ctx.save();
    ctx.globalAlpha = facial;
    ctx.translate(lookX, lookY);
    cheek(ctx, -26, 8, 0.87, palette);
    cheek(ctx, 26, 8, 0.87, palette);
    ctx.lineCap = "round";
    if (impact > 0.45 || typing > 0.5) {
      ellipse(ctx, 0, 9, 3.3, 4.2, palette.eye);
    } else {
      const joy = max(grin, heartEyes);
      ctx.beginPath();
      ctx.moveTo(-5.6, 7.2);
      ctx.bezierCurveTo(-4.4, 12.6 + joy * 3.3, 4.4, 12.6 + joy * 3.3, 5.6, 7.2);
      stroke(ctx, palette.eye, 2.75);
      if (joy > 0.56) {
        ctx.fillStyle = palette.blush;
        ctx.fill();
      }
    }
    if (shades > 0) drawShades(ctx, pose, palette);
    if (pose.cover) coverEyes(ctx, pose.cover, palette);
    ctx.restore();
  }
  ctx.restore();
}

// 播放键从 o 里弹出，先压弯兔耳，再落在 q 上，最后滚回 o。
const beats = { launch: 2.16, ears: 2.94, q: 3.59, home: 4.12 };
function ballPoint(t: number, space: number) {
  const { launch, ears, q, home } = beats;
  const start = 140 + space;
  const ring = 66 + space;
  let x, y;
  if (t < ears) {
    const p = clamp((t - launch) / (ears - launch));
    x = mix(start, 25, p);
    y = -46 * p - 354 * p * (1 - p);
  } else if (t < q) {
    const p = clamp((t - ears) / (q - ears));
    x = mix(25, ring, p);
    y = mix(-46, -38, p) - 232 * p * (1 - p);
  } else {
    const p = clamp((t - q) / (home - q));
    x = mix(ring, start, p);
    y = -38 * (1 - p) - 164 * p * (1 - p);
  }
  return { x, y };
}
function toss(ctx: CanvasRenderingContext2D, pose: Pose, palette: Palette) {
  const { game, space, impact, play, squashO } = pose;
  if (play <= 0.001) return;
  const { launch, ears, home } = beats;
  const flight = span(game, launch, launch + 0.17, home - 0.1, home + 0.12);
  const { x, y } = ballPoint(game, space);
  if (flight > 0.01) {
    ctx.save();
    ctx.globalAlpha = flight * 0.9;
    for (let i = 1; i <= 4; i++) {
      const trail = ballPoint(game - i * 0.024, space);
      ellipse(ctx, trail.x, trail.y, 3.6 - i * 0.65, 3.6 - i * 0.65, "#fff9de");
    }
    ctx.restore();
  }
  if (impact > 0.015) {
    for (const side of [-1, 1]) {
      const s = clamp((game - ears + 0.12) / 0.43);
      capsule(
        ctx,
        side * (33 + s * 14),
        -64 - s * 9,
        side * (33 + s * 14 + 7 * impact),
        -64 - s * 9 - 6 * impact,
        3.3 * impact,
        palette.accent,
      );
      starTick(ctx, side * (44 + s * 14), -50 - s * 9, 5 * impact, "#ffb454", 0.23 * side);
    }
  }
  const turn = tau * smooth(launch, home, game);
  const r = play * (10.2 - 1.4 * flight);
  playButton(ctx, x + 1.0, y + 4 * squashO, r, turn, flight, palette.accent);
}
function feelings(ctx: CanvasRenderingContext2D, pose: Pose, palette: Palette) {
  if (pose.heartTime > 0 && pose.heartTime < 1.15) {
    for (const [delay, x, size] of [
      [0, 51, 11],
      [0.13, 73, 7],
      [0.21, -47, 6],
    ]) {
      const p = clamp((pose.heartTime - delay) / 0.91);
      const amount = span(p, 0, 0.16, 0.57, 1);
      heart(
        ctx,
        x * (0.72 + p * 0.41) + 4 * sin(p * 6),
        -41 - 65 * p,
        size * amount,
        palette.heart,
        0.3 * sin(6 * p) + 0.19,
      );
    }
  }
  if (pose.shades > 0.1) {
    starTick(ctx, 32, -8, 9 * pulse(pose.shine, 0.73, 0.15), palette.glass, 0.17);
    const ping = pose.shades * sin(Math.PI * pose.shine);
    for (const side of [-1, 1]) {
      starTick(ctx, side * 50, -48, 8 * ping, "#ffb74d", 0.08);
    }
  }
}
function paletteFor(ink: string) {
  const dark = ink === inks.night;
  return {
    ink,
    eye: dark ? "#2c2520" : "#fff",
    inner: dark ? "#ea9c80" : "#ffc0a2",
    blush: dark ? "#ff765f" : "#ff988a",
    accent: dark ? "#ffaf51" : coral,
    heart: dark ? "#ff7399" : "#ff5079",
    glass: dark ? "#deaa69" : "#ffe0a6",
  };
}
/** 字形收回后再留出圆点落稳的时间，静止时只响应悬停。 */
export function poseAt(time: number, scene: Gesture = "intro", look: Look = {}) {
  const end = { intro: 7.2, catch: 4.85, love: 2.62, cool: 2.93, listen: 2.12, idle: 0 }[scene];
  const settled = scene === "idle" || time >= end + 0.24;
  const start = scene === "intro" ? 0.51 : 0.237;
  const reveal = settled ? 0 : span(time, start, start + 0.48, end - 0.6, end);
  const game = scene === "intro" || scene === "catch" ? time : -10;
  const listen = scene === "listen" ? span(time, 0.23, 0.66, 1.36, 2.08) : 0;
  const love = scene === "love" ? time - 0.68 : scene === "intro" ? time - 4.67 : -10;
  const cool = scene === "cool" ? time - 0.51 : scene === "intro" ? (time - 5.64) * 1.56 : -10;
  const enterKick = settled ? 0 : pulse(time, start + 0.58, 0.154);
  const impact = pulse(game, beats.ears + 0.046, 0.113);
  const sight = span(game, 1.56, 1.92, 4.09, 4.48);
  const heartEyes = span(love, 0.03, 0.23, 0.74, 0.97);
  const shades = span(cool, 0.03, 0.32, 1.37, 1.62);
  const wink = max(pulse(game, 1.38, 0.118), pulse(love, 1.05, 0.134));
  const space = 20 * reveal + enterKick * 3 + impact * 3;
  const ball = ballPoint(game, space);
  const bounce = settled
    ? 0
    : pulse(time, start - 0.018, 0.097) + 0.54 * pulse(time, end - 0.25, 0.102);
  const earlyDrop = span(time, 0, 0.108, start, start + 0.16);
  const hop = (side: number) => {
    const peek = (look.hover ?? 0) * (side === 1 ? 4 : 2);
    if (settled) return peek;
    const takeoff = start - 0.167 + side * 0.045;
    const ascent = 13 * pulse(time, takeoff + 0.118, 0.099) * earlyDrop;
    const landing = 8 * pulse(time, end - 0.034 + side * 0.025, 0.088);
    return ascent + landing + (1 - reveal) * peek;
  };
  /** 收耳时同步消退输入反馈，让静止帧的两个圆点恢复原形。 */
  const focus = reveal * (look.typing ?? 0);
  const grin = max(
    pulse(love, 0.4, 0.39) * 0.64,
    pulse(game, 4.37, 0.176),
    pulse(love, 1.24, 0.18),
  );
  return {
    settled,
    reveal,
    space,
    game,
    impact,
    heartEyes,
    shades,
    wink,
    bounce,
    listen,
    grin,
    heartTime: love,
    shine: smooth(0.37, 1.31, cool),
    play:
      1 -
      0.21 * reveal +
      0.21 * span(game, 1.54, 1.89, 4.28, 4.57) +
      0.13 * pulse(game, 1.89, 0.1) +
      0.12 * pulse(game, 4.21, 0.09),
    hopLeft: hop(-1),
    hopRight: hop(1),
    squashQ: pulse(game, beats.q + 0.045, 0.082),
    squashO: pulse(game, beats.launch - 0.112, 0.121) + pulse(game, beats.home + 0.045, 0.102),
    lift:
      enterKick * 6 +
      heartEyes * 4 +
      shades * (1.6 + 2.6 * sin(cool * 10)) +
      3 * pulse(game, 3.19, 0.115),
    headturn: sight + listen * 0.5,
    gazeX: mix(look.x || 0, clamp(ball.x / 89), sight),
    gazeY: mix(look.y || 0, mix(1, -0.94, smooth(4, 96, -ball.y)), sight),
    blink: settled
      ? 0
      : max(pulse(time, start + 0.423, 0.072), pulse(game, 2.99, 0.077), pulse(love, -0.16, 0.084)),
    flop: max(pulse(game, 1.5, 0.25), pulse(love, 1.04, 0.34), shades * 0.83, listen * 0.71),
    tilt:
      -enterKick +
      sin(time * 3.6) * 0.19 +
      wink * 0.77 +
      sight * 0.32 +
      sin(cool * 9) * shades * 0.91,
    typing: focus,
    nod: 3.5 * sin(time * 6.1) + 6 * focus * sin(time * 18) + 6 * enterKick,
  };
}
export function lettering(ctx: CanvasRenderingContext2D, pose: Pose, ink: string) {
  const palette = paletteFor(ink);
  const { game, squashQ, squashO, space, bounce, impact, shades } = pose;
  drawM(ctx, ink, space, bounce + impact + shades * 0.31);
  roundLetter(ctx, 66 + space, ink, true, squashQ, 4 * pulse(game, 3.48, 0.075), -0.048 * squashQ);
  roundLetter(ctx, 140 + space, ink, false, squashO, 5 * pulse(game, 2.27, 0.106), 0.1 * shades);
  drawDoubleI(ctx, pose, palette);
  toss(ctx, pose, palette);
  feelings(ctx, pose, palette);
}
export function drawHero(ctx: CanvasRenderingContext2D, pose: Pose, ink: string) {
  const { width, height, originX, baselineY } = markBox;
  ctx.setTransform(ctx.canvas.width / width, 0, 0, ctx.canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.translate(originX, baselineY);
  lettering(ctx, pose, ink);
}
const sparks = Array.from({ length: 94 }, (_, i) => ({
  x: (i * 0.61803398875 + 0.037) % 1,
  y: (i * 0.37182 + 0.137 + sin(i * 8) * 0.031) % 1,
  r: 0.65 + (i % 9) * 0.17,
  time: i * 1.672,
}));

// 两道镜头光弧留在画幅边缘，鼠标移动时和云层错开。
function sweep(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  phase: number,
  reverse: boolean,
) {
  ctx.save();
  if (reverse) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  const high = reverse ? 0.21 : 0.41;
  const y = sin(phase * 0.43 + (reverse ? 2 : 0)) * 0.033;
  const g = gradient(ctx, 0, 0, w * 0.46, 0, [
    [0, "#feffff2e"],
    [0.28, "#fbffffb0"],
    [0.68, "#ffffff65"],
    [1, "#ffffff00"],
  ]);
  const veil = gradient(ctx, 0, 0, w * 0.44, 0, [
    [0, "#ffffff09"],
    [0.32, "#feffff27"],
    [0.72, "#ffffff0f"],
    [1, "#ffffff00"],
  ]);
  const drawLine = (f: number) => {
    ctx.moveTo(-0.1 * w, (high - 0.36 + f * 0.27) * h);
    ctx.bezierCurveTo(
      0.064 * w,
      (high + 0.05 + f * 0.09 + y) * h,
      0.19 * w,
      (high + 0.21 + f * 0.022 + y) * h,
      0.48 * w,
      (high + 0.22 - f * 0.13 - y) * h,
    );
  };
  ctx.beginPath();
  drawLine(0);
  ctx.bezierCurveTo(
    0.19 * w,
    (high + 0.21 + 0.022 + y) * h,
    0.064 * w,
    (high + 0.14 + y) * h,
    -0.1 * w,
    (high - 0.09) * h,
  );
  ctx.fillStyle = veil;
  ctx.fill();
  for (const [shift, opacity, width] of [
    [0, 0.65, 1.5],
    [0.07, 0.54, 0.85],
    [0.24, 0.23, 1],
    [1, 0.7, 1.1],
  ]) {
    ctx.globalAlpha = opacity;
    ctx.lineWidth = width;
    ctx.strokeStyle = g;
    ctx.beginPath();
    drawLine(shift);
    ctx.stroke();
  }
  ctx.restore();
}
export function renderAir(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  theme: Scene,
  offsetX: number,
  offsetY: number,
) {
  const night = theme === "night";
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.translate(offsetX * 9, offsetY * 5);
  sweep(ctx, width, height, t, false);
  sweep(ctx, width, height, t, true);
  for (const [i, s] of sparks.entries()) {
    const x = (s.x + 0.009 * sin(t * 0.37 + s.time)) * width;
    const y = (s.y + 0.012 * cos(t * 0.44 + s.time)) * height;
    const a = 0.68 + 0.32 * sin(t * 1.5 + s.time);
    const distance = Math.hypot(s.x - 0.5, s.y - 0.38);
    const bright = smooth(0.12, 0.37, distance);
    ctx.globalAlpha = bright * a * (night ? 0.94 : 0.74);
    if (i % 7 === 0) flare(ctx, x, y, s.r * 4 * a + 2, "white", 0.14 * sin(s.time + t * 0.9));
    else ellipse(ctx, x, y, s.r, s.r, "white");
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.082 + i * 0.341 + 0.28) % 1;
    const x = width * (1.2 - 1.42 * p);
    const y = height * (0.025 + 0.48 * p + i * 0.057);
    const len = min(width * 0.16, 242);
    ctx.globalAlpha = sin(p * Math.PI) ** 2 * (night ? 0.78 : 0.6);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y - len * 0.34);
    ctx.strokeStyle = gradient(ctx, x, y, x + len, y - len * 0.34, [
      [0, "#fff"],
      [1, "#ffffff00"],
    ]);
    ctx.lineWidth = i === 1 ? 1.55 : 0.85;
    ctx.stroke();
    flare(ctx, x, y, i === 1 ? 5 : 2, "white", 0.2);
  }
  ctx.restore();
}
