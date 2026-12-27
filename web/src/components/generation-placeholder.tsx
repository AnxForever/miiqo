import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, RotateCcw, TriangleAlert, X } from "lucide-react";

import failedPose from "@/assets/auth/fail.webp";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TaskIdTag } from "@/components/task-id-tag";
import { cn } from "@/lib/utils";
import { normalizeProgress } from "@/utils/tasks/node-view";
import {
  GenerationMotion,
  type MotionKind,
  type MotionPhase,
} from "@/components/miiqo/generation-motion";

type PlaceholderBoxProps = {
  /** 框的尺寸、圆角等：画布节点按画幅给 style，首页格子给高度类，这里不定尺寸 */
  className?: string;
  style?: CSSProperties;
};

/**
 * 生成中的占位：米可兔展示媒体类型和阶段，进度已知时再画进度条。
 * 画布节点和首页结果格子共用，纯展示，任务状态怎么来的、取消怎么接都由调用方决定。
 * 在画布节点里，调用方要给 `nodrag`（取消按钮已带）并让外层负责圆角。
 * @param title 标题，如「生成中」
 * @param detail 标题下的小字说明
 * @param progress 进度 0–100；未知不传或传 null
 * @param onCancel 取消任务；不传就不显示按钮
 * @param cancelling 取消请求进行中：按钮禁用并转圈
 */
export function PendingPlaceholder({
  title,
  phase = "running",
  mediaType = "video",
  detail,
  progress,
  onCancel,
  cancelling,
  className,
  style,
}: PlaceholderBoxProps & {
  title: string;
  phase?: MotionPhase;
  mediaType?: MotionKind;
  detail?: string;
  progress?: number | null;
  onCancel?: () => void;
  cancelling?: boolean;
}) {
  const { t } = useTranslation("generation");
  const percentage = normalizeProgress(progress);
  return (
    <div
      data-slot="generation-placeholder"
      className={cn("mq-render relative overflow-hidden", className)}
      style={style}
      role="status"
      aria-live="polite"
      aria-atomic="false"
    >
      <Skeleton className="mq-render-sky absolute inset-0 rounded-none" />
      <div className="mq-render-body" data-cancel={!!onCancel || undefined}>
        <GenerationMotion media={mediaType} phase={phase} />
        <div className="mq-render-title">
          {title}
          {percentage !== null && (
            <span aria-hidden className="tabular-nums">
              {percentage}%
            </span>
          )}
        </div>
        {detail && (
          <p className="mq-render-detail" aria-live="off">
            {detail}
          </p>
        )}
        {percentage === null && phase === "running" && (
          <div aria-hidden className="mq-render-activity" data-slot="generation-activity" />
        )}
        {percentage !== null && (
          <div
            className="mq-render-track"
            role="progressbar"
            aria-label={title}
            aria-valuenow={percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div style={{ transform: "scaleX(" + percentage / 100 + ")" }} />
          </div>
        )}
      </div>
      {onCancel && (
        <Button
          variant="outline"
          size="xs"
          className="mq-render-cancel nodrag bg-card/80 absolute right-2 bottom-2 backdrop-blur"
          type="button"
          aria-busy={cancelling || undefined}
          disabled={cancelling}
          onClick={onCancel}
        >
          {cancelling ? <Loader2 className="motion-safe:animate-spin" /> : <X />}
          {t("placeholder.cancel")}
        </Button>
      )}
    </div>
  );
}

/**
 * 生成失败的占位：失败原因、退款说明、可复制的任务编号和重试按钮。
 * 画布节点和首页结果格子共用，纯展示。
 * @param message 给用户看的失败原因
 * @param refunded 是否提示「积分已退回」
 * @param taskRef 任务编号，到后端日志里定位用；没有就不显示
 * @param onRetry 重新提交一个新任务；不传就不显示按钮
 * @param retryDisabled 重试按钮是否禁用
 * @param retryHint 重试按钮悬停时的说明，写清为什么点不了
 */
export function FailedPlaceholder({
  message,
  refunded,
  taskRef,
  onRetry,
  retryDisabled,
  retrying,
  retryHint,
  className,
  style,
}: PlaceholderBoxProps & {
  message: string;
  refunded?: boolean;
  taskRef?: string | null;
  onRetry?: () => void;
  retryDisabled?: boolean;
  retrying?: boolean;
  retryHint?: string;
}) {
  const { t } = useTranslation("generation");
  return (
    <div
      data-slot="generation-placeholder"
      className={cn(
        "mq-render-error bg-destructive/5 text-foreground flex min-w-0 flex-col items-center justify-center gap-2 overflow-hidden px-4 text-center text-xs",
        className,
      )}
      style={style}
      role="alert"
    >
      <div data-slot="generation-failure" className="mq-render-issue" aria-hidden>
        <img alt="" loading="lazy" draggable={false} src={failedPose} width={60} height={62} />
        <TriangleAlert className="text-destructive size-4 shrink-0" />
      </div>
      <p
        className="line-clamp-3 max-w-full font-medium leading-relaxed wrap-anywhere"
        title={message}
      >
        {message}
      </p>
      {refunded && <p className="text-muted-foreground">{t("placeholder.refunded")}</p>}
      <TaskIdTag id={taskRef} className="nodrag nowheel" />
      {onRetry && (
        <span title={retryHint}>
          <Button
            variant="outline"
            size="xs"
            className="nodrag min-h-8 rounded-full px-3"
            type="button"
            disabled={retryDisabled || retrying}
            aria-busy={retrying || undefined}
            onClick={onRetry}
          >
            {retrying ? <Loader2 className="motion-safe:animate-spin" /> : <RotateCcw />}
            {t("placeholder.retry")}
          </Button>
        </span>
      )}
    </div>
  );
}
