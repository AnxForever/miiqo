import { drawHero, inks, poseAt, type Scene } from "@/components/miiqo/art";
import { DURATION } from "@/lib/motion";

/** 只根据表单状态驱动角色，输入的文字和密码不进入动画模块。 */
export const poses = [
  "take",
  "board",
  "wave",
  "think",
  "sleep",
  "look",
  "monitor",
  "fail",
] as const;
export type Pose = (typeof poses)[number];

/** 各姿势的混合比例，和始终为 1。 */
export type Weights = Record<Pose, number>;

function initial(pose: Pose): Weights {
  const weights = { take: 0, board: 0, wave: 0, think: 0, sleep: 0, look: 0, monitor: 0, fail: 0 };
  weights[pose] = 1;
  return weights;
}

const openTime = 2 * DURATION.slow;
const blinkAt = DURATION.fast + openTime + DURATION.slow;
const closeAt = blinkAt + DURATION.slow + DURATION.fast;
const endTime = closeAt + openTime;
const followTime = DURATION.slow + DURATION.fast / 2;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
function ease(n: number) {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
}

/** 形态和表情各用自己的进度。第一次聚焦后交给表单控制，收耳途中也能原路展开。 */
export function createMotion(start: Pose, focused = false) {
  const weights = initial(start);
  const follow = initial(start);
  const from = { ...weights };
  const trailing = { ...follow };
  let target = start;
  let elapsed = 0;
  let intro = focused ? endTime : 0;
  let progress = 0;
  let greetingBlink = 0;

  function blend(output: Weights, source: Weights, fraction: number) {
    const eased = ease(fraction);
    for (const pose of poses) {
      output[pose] = source[pose] * (1 - eased) + (pose === target ? eased : 0);
    }
  }
  return {
    weights,
    follow,
    get reveal() {
      return ease(progress);
    },
    get greetingBlink() {
      return greetingBlink;
    },
    set(next: Pose, active: boolean) {
      focused = active;
      if (focused) intro = endTime;
      if (next === target) return;
      Object.assign(from, weights);
      Object.assign(trailing, follow);
      target = next;
      elapsed = 0;
    },
    advance(seconds: number) {
      elapsed += seconds;
      blend(weights, from, elapsed / DURATION.slow);
      blend(follow, trailing, elapsed / followTime);
      if (intro < endTime) {
        intro = Math.min(endTime, intro + seconds);
        greetingBlink = ease(1 - Math.abs(intro - blinkAt) / (DURATION.base / 2));
        progress = clamp(Math.min(intro - DURATION.fast, endTime - intro) / openTime);
        return intro < endTime;
      }
      /** 半途接管时从当前眼睑位置睁开。 */
      greetingBlink = Math.max(0, greetingBlink - (seconds * 2) / DURATION.base);
      const direction = focused ? 1 / (DURATION.slow + DURATION.fast) : -1 / openTime;
      progress = clamp(progress + direction * seconds);
      return focused ? progress < 1 || elapsed < followTime : progress > 0;
    },
  };
}

/** 归位时完全采用首页静态字形，避免眨眼或遮眼压扁两个 i 的圆点。 */
export function authExpression(motion: ReturnType<typeof createMotion>, blink: number) {
  const letters = poseAt(0, "idle");
  const { reveal, weights, follow } = motion;
  if (reveal === 0) return { ...letters, cover: 0 };
  const { look, sleep, wave, monitor, fail, think } = weights;
  const hop = 4 * reveal * (1 - reveal);
  const face = ease((reveal - 0.45) / 0.55);
  return {
    ...letters,
    settled: false,
    reveal,
    space: 20 * reveal,
    lift: 4 * hop + face * (3 * wave - 1.6 * sleep),
    hopLeft: 5 * hop,
    hopRight: 3 * hop,
    gazeX: 0.92 * look + 0.55 * monitor - 0.35 * think,
    gazeY: 0.29 * look - 0.67 * think + 0.64 * monitor,
    headturn: look,
    tilt: 0.7 * look - 1.5 * think + 0.86 * wave - 0.42 * sleep,
    blink: face * Math.max(motion.greetingBlink, blink, Math.min(1, sleep * 2.3)),
    grin: face * 0.94 * wave,
    impact: face * 0.64 * fail,
    flop:
      reveal * (0.3 * follow.look + 0.9 * follow.think + 0.5 * follow.wave + 0.76 * follow.sleep),
    nod: 5 * hop + 3 * follow.wave - 5 * follow.think,
    typing: face * (0.62 * monitor + 0.45 * sleep),
    cover: face * Math.max(0, (sleep - 0.14) / 0.86),
  };
}

/** 帧循环只覆盖出场、表情变化和短眨眼；空闲、隐藏及减少动态时不持续绘制。 */
export function animateWordmark(
  canvas: HTMLCanvasElement,
  initialPose: Pose,
  initialScene: Scene,
  initialFocus: boolean,
) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const motion = createMotion(initialPose, initialFocus);
  let scene = initialScene;
  let pose = initialPose;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let timer = 0;
  let last = 0;
  let focused = initialFocus;
  let blinkTime = 1;

  function pause() {
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    frame = 0;
    last = 0;
  }
  function paint(now: number) {
    frame = 0;
    const dt = reduced.matches
      ? endTime
      : last
        ? Math.max(0, Math.min(0.08, (now - last) / 1000))
        : 0;
    last = now;
    blinkTime += dt;
    const moving = motion.advance(dt);
    const blink = Math.sin(Math.PI * Math.min(1, blinkTime / DURATION.base)) ** 2;
    drawHero(context!, authExpression(motion, blink), inks[scene]);
    if (reduced.matches) return;
    if (moving || (motion.reveal > 0 && blinkTime < DURATION.base)) {
      frame = requestAnimationFrame(paint);
    } else {
      last = 0;
      if (focused && pose !== "sleep" && pose !== "fail") {
        timer = window.setTimeout(() => {
          blinkTime = 0;
          frame = requestAnimationFrame(paint);
        }, 3400);
      }
    }
  }
  function resume() {
    pause();
    if (!document.hidden) paint(performance.now());
  }
  document.addEventListener("visibilitychange", resume);
  reduced.addEventListener("change", resume);
  resume();
  return {
    update(next: Pose, theme: Scene, active: boolean) {
      if (pose === next && scene === theme && focused === active) return;
      scene = theme;
      pose = next;
      focused = active;
      motion.set(next, active);
      resume();
    },
    dispose() {
      pause();
      document.removeEventListener("visibilitychange", resume);
      reduced.removeEventListener("change", resume);
    },
  };
}
