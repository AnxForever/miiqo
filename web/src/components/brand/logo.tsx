import type { ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils";

type LogoProps = Omit<ComponentPropsWithoutRef<"img">, "width" | "height" | "alt"> & {
  /** 图标边长，单位为像素。 */
  size?: number;
  /** 深色舞台上增加浅色投影。 */
  bright?: boolean;
  /** 加载时轻轻跳动，减少动态效果时静止。 */
  animated?: boolean;
};

/** 与导航栏的三维米可兔共用首帧。助手欢迎和加载失败时可传入对应的表情。 */
export function Logo({
  size = 32,
  bright = false,
  animated = false,
  src = `${import.meta.env.BASE_URL ?? "/"}miiqo.png`,
  className,
  ...props
}: LogoProps) {
  return (
    <img
      data-slot="logo"
      data-brand="miiqo"
      aria-hidden="true"
      alt=""
      draggable={false}
      width={size}
      height={size}
      src={src}
      className={cn(
        "pointer-events-none shrink-0 object-contain select-none",
        bright && "drop-shadow-sm drop-shadow-beam-bright/50",
        animated && "logo-anim",
        className,
      )}
      {...props}
    />
  );
}
