import { createContext, useContext, useEffect, useRef } from "react";

import "./rabbit-mark.css";

/** 登录弹窗盖住侧栏时暂停背景的 WebGL 图标，直达登录页也无需下载 Three.js。 */
export const RabbitMotionPaused = createContext(false);

/** 同一模型的正面渲染图用作首帧和静态图标，只有能播放动画时才加载 Three.js。 */
export function RabbitMark() {
  const paused = useContext(RabbitMotionPaused);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (paused) return;
    const canvas = canvasRef.current;
    const trigger = canvas?.closest<HTMLElement>("a, button");
    if (!canvas || !trigger || typeof WebGL2RenderingContext === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let unmounted = false;
    let stop: (() => void) | undefined;

    const sync = async () => {
      if (reduced.matches) {
        stop?.();
        stop = undefined;
        return;
      }
      try {
        const { animateRabbit } = await import("./rabbit-scene");
        if (!unmounted && !reduced.matches && !stop) stop = animateRabbit(canvas, trigger);
      } catch {
        // 分包无法加载或设备拒绝 WebGL 时继续展示首帧。
        canvas.removeAttribute("data-ready");
      }
    };

    void sync();
    reduced.addEventListener("change", sync);
    return () => {
      unmounted = true;
      reduced.removeEventListener("change", sync);
      stop?.();
    };
  }, [paused]);

  return (
    <span
      data-slot="logo"
      data-variant="rabbit"
      aria-hidden="true"
      className="mq-rabbit-mark shrink-0"
    >
      <span className="mq-rabbit-figure">
        <img src={`${import.meta.env.BASE_URL ?? "/"}miiqo.png`} alt="" draggable={false} />
        <canvas ref={canvasRef} width={128} height={128} />
      </span>
    </span>
  );
}
