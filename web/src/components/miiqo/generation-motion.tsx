import { Image as ImageIcon, Play, ArrowDownToLine, Upload, Clock3 } from "lucide-react";
import type { PendingPhase } from "@/utils/tasks/node-view";
import monitoring from "@/assets/auth/monitor.webp";
import waiting from "@/assets/auth/think.webp";
import clapper from "@/assets/auth/board.webp";
import "./generation-motion.css";

export type MotionKind = "image" | "video" | "audio";
export type MotionPhase = PendingPhase["phase"] | "uploading";
const icons = { queued: Clock3, uploading: Upload, finalizing: ArrowDownToLine };

/** 每个真实任务只使用一个图案。运行阶段按媒体区分，排队、上传与保存以实际阶段为准。 */
export function GenerationMotion({ media, phase }: { media: MotionKind; phase: MotionPhase }) {
  const StepIcon = phase === "running" ? null : icons[phase];
  const actor = phase === "queued" ? waiting : phase === "finalizing" ? clapper : monitoring;
  return (
    <div
      className="mq-render-art"
      aria-hidden
      data-slot="generation-motion"
      data-media={media}
      data-phase={phase}
    >
      <img key={phase} src={actor} loading="lazy" width={66} height={72} draggable={false} alt="" />
      {StepIcon ? (
        <span className="mq-render-step">
          <StepIcon size={17} />
        </span>
      ) : media === "image" ? (
        <span className="mq-render-photo">
          <ImageIcon size={19} />
        </span>
      ) : media === "video" ? (
        <span className="mq-render-reel">
          <Play size={14} fill="currentColor" />
        </span>
      ) : (
        <span className="mq-render-wave">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  );
}
