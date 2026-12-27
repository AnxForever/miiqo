import { useEffect, useRef } from "react";
import type { Scene } from "@/components/miiqo/art";

/** 胶片采用本地短剧样片。同一条弧线两端的画面跟随片场天色。 */
const frames = ["animation_3d", "clay_stop_motion", "anime_90s", "chinese_cyber_3d"];
const order = {
  sky: [2, 0, 3, 1, 2, 0],
  sunset: [0, 2, 1, 3, 0, 1],
  night: [2, 3, 0, 2, 1, 3],
};

/** 先拼平面胶片和齿孔，再沿正弦曲线投影。仅在首次加载和天色改变时重绘。 */
function drawFilm(ctx: CanvasRenderingContext2D, photos: HTMLImageElement[], scene: Scene) {
  const strip = document.createElement("canvas");
  strip.width = ctx.canvas.width;
  strip.height = 252;
  const sheet = strip.getContext("2d");
  if (!sheet) return;
  sheet.fillStyle = getComputedStyle(ctx.canvas).color;
  sheet.fillRect(0, 0, strip.width, strip.height);
  for (let x = 0; x < strip.width; x += 30) {
    sheet.clearRect(x, 7, 17, 11);
    sheet.clearRect(x, strip.height - 18, 17, 11);
  }
  order[scene].forEach((photo, index) => {
    sheet.drawImage(photos[photo], index * 328 - 92, 26, 320, 200);
  });
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  for (let x = 0; x < width; x++) {
    const progress = x / width;
    const bend = Math.sin((progress - 0.02) * 2 * Math.PI);
    const center = height / 2 + 144 * bend - 85 * (progress - 0.5);
    const depth = Math.round(strip.height * (0.96 + 0.08 * bend));
    ctx.drawImage(strip, x, 0, 1, strip.height, x, Math.round(center - depth / 2), 1, depth);
  }
}

export function AuthFilm({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    let active = true;
    const photos = frames.map((name) => {
      const image = new window.Image();
      image.src = import.meta.env.BASE_URL + "drama-styles/" + name + ".webp";
      return image;
    });
    void Promise.allSettled(photos.map((image) => image.decode())).then(() => {
      if (!active) return;
      const loaded = photos.filter((image) => image.naturalWidth > 0);
      if (loaded.length)
        drawFilm(
          ctx,
          photos.map((image) => (image.naturalWidth ? image : loaded[0])),
          scene,
        );
    });
    return () => {
      active = false;
    };
  }, [scene]);
  return <canvas ref={ref} width={1640} height={1024} data-slot="auth-film" aria-hidden />;
}
