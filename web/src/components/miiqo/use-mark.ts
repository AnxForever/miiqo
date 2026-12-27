import { useCallback, useEffect, useRef } from "react";
import { drawHero, inks, poseAt, renderAir, type Gesture, type Scene } from "./art";

/** 在创作页和其他页之间来回切换时，同一页面会话只播一次开场。 */
let introPlayed = false;

function fit(canvas: HTMLCanvasElement, limit: number) {
  const scale = Math.min(window.devicePixelRatio || 1, limit);
  const w = Math.max(1, Math.round(canvas.clientWidth * scale));
  const h = Math.max(1, Math.round(canvas.clientHeight * scale));
  if (w !== canvas.width || h !== canvas.height) {
    canvas.width = w;
    canvas.height = h;
  }
}

/** 动画时钟与输入状态分开，避免逐帧重渲染模型和积分控件。 */
export function useMark(scene: Scene, paused: boolean) {
  const mark = useRef<HTMLCanvasElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);
  const clouds = useRef<HTMLImageElement>(null);
  const state = useRef({
    time: 0,
    start: 0,
    typed: -Infinity,
    gesture: "idle" as Gesture,
    x: 0,
    y: 0,
    hover: 0,
  });

  const play = useCallback(
    (gesture: Gesture) => {
      const s = state.current;
      if (paused || s.gesture !== "idle") return;
      if (gesture === "intro") {
        if (introPlayed) return;
        introPlayed = true;
      }
      s.start = s.time;
      s.gesture = gesture;
    },
    [paused],
  );

  /** 连续敲键只更新耳朵和视线，停笔三秒后才允许下一次探头。 */
  const listen = useCallback(() => {
    if (paused) return;
    const s = state.current;
    if (s.time - s.typed >= 3) play("listen");
    s.typed = s.time;
  }, [paused, play]);

  const hover = useCallback(
    (inside: boolean) => {
      state.current.hover = inside && !paused ? 1 : 0;
    },
    [paused],
  );

  useEffect(() => {
    const word = mark.current;
    const air = sky.current;
    const cloud = clouds.current;
    if (!word || !air || !cloud) return;
    const ctx = word.getContext("2d");
    const backdrop = air.getContext("2d");
    if (!ctx || !backdrop) return;

    const s = state.current;
    if (paused) {
      s.gesture = "idle";
      s.typed = -Infinity;
      s.x = 0;
      s.y = 0;
      s.hover = 0;
    } else {
      play("intro");
    }

    const ink = inks[scene];
    let handle = 0;
    let last = 0;
    let airTime = -1;
    let aimX = 0;
    let aimY = 0;
    let peek = 0;

    const paint = (redraw = false) => {
      const typing = Math.max(0, 1 - (s.time - s.typed) * 2);
      const focused = typing > 0 || s.gesture === "listen";
      s.x += ((focused ? 0 : aimX) - s.x) * 0.1;
      s.y += ((focused ? 0.88 : aimY) - s.y) * 0.1;

      /** 字标落稳后只更新云层，指针进入或离开时再轻抬或放下两个圆点。 */
      if (redraw || s.gesture !== "idle" || peek !== s.hover) {
        peek += (s.hover - peek) * 0.22;
        if (Math.abs(s.hover - peek) < 0.01) peek = s.hover;
        const pose = poseAt(s.time - s.start, s.gesture, { x: s.x, y: s.y, hover: peek, typing });
        drawHero(ctx, pose, ink);
        if (pose.settled) s.gesture = "idle";
      }

      if (!redraw && s.time - airTime < 1 / 30) return;
      airTime = s.time;
      const width = air.clientWidth;
      const height = air.clientHeight;
      if (!width || !height) return;
      backdrop.setTransform(air.width / width, 0, 0, air.height / height, 0, 0);
      renderAir(backdrop, width, height, s.time, scene, s.x, s.y);
      const x = 1.32 * Math.sin(s.time * 0.33) + s.x * 0.57;
      const y = 0.76 * Math.cos(s.time * 0.39) + s.y * 0.38;
      cloud.style.transform = "translate3d(" + x + "%," + y + "%,0)";
    };
    const tick = (now: number) => {
      if (last) s.time += Math.min(0.08, (now - last) / 1000);
      last = now;
      paint();
      handle = requestAnimationFrame(tick);
    };
    const resume = () => {
      cancelAnimationFrame(handle);
      last = 0;
      if (!paused && !document.hidden) handle = requestAnimationFrame(tick);
    };
    const resize = () => {
      fit(word, 2.5);
      fit(air, 1.25);
      paint(true);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      aimX = (event.clientX / window.innerWidth) * 2 - 1;
      aimY = (event.clientY / window.innerHeight) * 2 - 1;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(word);
    observer.observe(air);
    resize();
    resume();
    if (!paused) window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("visibilitychange", resume);
    return () => {
      cancelAnimationFrame(handle);
      observer.disconnect();
      window.removeEventListener("pointermove", move);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [paused, scene, play]);

  return { mark, sky, clouds, play, listen, hover };
}
