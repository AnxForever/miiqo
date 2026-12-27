import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Sparkles } from "lucide-react";
import { variantUrl } from "@/utils/canvas/media-lod";
import type { MotionKind } from "./generation-motion";

/** 只有亲眼经过等待阶段的同一个任务才能触发完成反馈。历史记录、切换版本和取消后恢复的旧素材不触发。 */
export function useGenerationArrival(
  taskId: string | undefined,
  pending: boolean,
  src: string | undefined,
) {
  const [state, setState] = useState({ taskId, pending, src, arrived: false });
  if (state.taskId !== taskId || state.pending !== pending || state.src !== src) {
    setState({
      taskId,
      pending,
      src,
      arrived: !!taskId && state.taskId === taskId && state.pending && !pending && !!src,
    });
  }
  return state.arrived;
}

/** 复用图片和视频封面原有的加载事件。成片按钮已可用时无需额外请求视频。 */
export function ResultArrival({ media, src }: { media: MotionKind; src: string }) {
  const { t } = useTranslation("generation");
  const marker = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const frame = marker.current?.parentElement;
    if (!frame || document.hidden) return;
    let timer: number | undefined;
    function hide() {
      setVisible(false);
      cleanup();
    }
    function cleanup() {
      window.clearTimeout(timer);
      frame?.removeEventListener("load", ready, true);
      frame?.removeEventListener("error", ready, true);
      document.removeEventListener("visibilitychange", hide);
    }
    function ready(event?: Event) {
      if (event && (event.target as Element)?.tagName !== "IMG") return;
      if (timer !== undefined || document.hidden) return;
      setVisible(true);
      timer = window.setTimeout(hide, 1600);
    }
    document.addEventListener("visibilitychange", hide);
    frame.addEventListener("load", ready, true);
    if (media === "video") frame.addEventListener("error", ready, true);
    const images = Array.from(frame.querySelectorAll("img"));
    if (
      media === "audio" ||
      (media === "video" && !variantUrl(src, "poster").hasVariant) ||
      images.some((image) => image.complete && image.naturalWidth > 0)
    )
      ready();
    return cleanup;
  }, [media, src]);
  return (
    <span ref={marker} className="mq-arrival-layer" role="status" aria-live="polite">
      {visible && (
        <span className="mq-arrival-badge" data-slot="generation-arrival" data-media={media}>
          <Check aria-hidden size={14} strokeWidth={2.5} />
          {t(`result.ready.${media}`)}
          <Sparkles aria-hidden className="mq-arrival-star" size={14} />
        </span>
      )}
    </span>
  );
}
