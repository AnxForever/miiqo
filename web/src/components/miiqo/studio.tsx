import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "motion/react";
import clouds from "@/assets/miiqo-sky.webp";
import type { Scene } from "./art";
import { useMark } from "./use-mark";
import { useScene } from "./scene";
import "./studio.css";

/** 只负责首页背景和字标。工作区使用原始的创作页签和输入卡片。 */
export function Studio({ children, covered = false }: { children: ReactNode; covered?: boolean }) {
  const scene = useScene((s) => s.scene);
  const reduced = useReducedMotion();
  const { mark, sky, clouds: cloudImage, hover, listen } = useMark(scene, covered || !!reduced);

  /** 切换时保留上一幅天空作为底图。首屏和减少动态模式直接展示目标，连续切换最多叠两层。 */
  const [layers, setLayers] = useState<Scene[]>([scene]);
  const current = layers[layers.length - 1];
  if (current !== scene || (reduced && layers.length > 1)) {
    setLayers(reduced ? [scene] : [current, scene]);
  }
  return (
    <div className="mq" data-scene={scene}>
      {typeof document !== "undefined" &&
        createPortal(
          <div className="mq-sky" data-scene={scene} aria-hidden>
            {layers.map((key) => (
              <div
                key={key}
                className="mq-layer"
                data-sky={key}
                onAnimationEnd={(event) => {
                  if (event.target === event.currentTarget && key === scene) setLayers([scene]);
                }}
              >
                <img
                  ref={key === scene ? cloudImage : undefined}
                  className="mq-clouds"
                  src={clouds}
                  alt=""
                  draggable={false}
                />
              </div>
            ))}
            <canvas ref={sky} />
          </div>,
          document.body,
        )}
      <div
        className="mq-main"
        onInput={(event) => {
          if (
            event.target instanceof HTMLTextAreaElement &&
            !(event.nativeEvent as InputEvent).isComposing
          )
            listen();
        }}
      >
        <h1
          className="mq-hero"
          onPointerEnter={(e) => e.pointerType === "mouse" && hover(true)}
          onPointerLeave={() => hover(false)}
        >
          <span className="sr-only">miiqo</span>
          <canvas ref={mark} aria-hidden />
        </h1>
        {children}
      </div>
    </div>
  );
}
