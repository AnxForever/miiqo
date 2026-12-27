import { useTranslation } from "react-i18next";
import { AlertCircle, RotateCcw, X } from "lucide-react";
import { GenerationMotion } from "@/components/miiqo/generation-motion";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { UploadTask } from "@/utils/assets/upload-queue";
import { normalizeProgress } from "@/utils/tasks/node-view";

/** 文件登记时上传已结束，用户可在失败后重试登记。 */
export function UploadCard({
  task,
  onCancel,
  onRetry,
}: {
  task: UploadTask;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation("editor");
  const failed = task.status === "failed";
  const queued = task.status === "queued";
  const registering = task.status === "registering";
  const label = t(failed ? "assetsUi.removeUpload" : "assetsUi.cancelUpload");
  const media = task.file.type.startsWith("video/")
    ? "video"
    : task.file.type.startsWith("audio/")
      ? "audio"
      : "image";
  const percentage = task.status === "uploading" ? normalizeProgress(task.percent) : null;
  return (
    <div
      data-slot="upload-card"
      data-status={task.status}
      className="mq-render relative aspect-square min-w-0 overflow-hidden rounded-2xl"
    >
      <div aria-hidden className="mq-render-sky absolute inset-0 rounded-[inherit]" />
      <div className="mq-render-body" role={failed ? "alert" : "status"} aria-atomic="false">
        {failed ? (
          <AlertCircle className="text-destructive size-5 shrink-0" />
        ) : (
          <GenerationMotion
            media={media}
            phase={queued ? "queued" : registering ? "finalizing" : "uploading"}
          />
        )}
        <span className="block w-full truncate text-xs font-medium" title={task.file.name}>
          {task.file.name}
        </span>
        {failed ? (
          <>
            <span
              className="text-destructive line-clamp-2 text-xs wrap-anywhere"
              title={task.error ?? undefined}
            >
              {task.error || t("assetsUi.uploadFailed")}
            </span>
            <Button
              type="button"
              className="pointer-events-auto shrink-0 rounded-full"
              variant="outline"
              size="sm"
              onClick={onRetry}
            >
              <RotateCcw />
              {t("assetsUi.retry")}
            </Button>
          </>
        ) : (
          <>
            <span className="text-muted-foreground text-xs tabular-nums">
              {queued
                ? t("assetsUi.uploadQueued")
                : registering
                  ? t("assetsUi.registering")
                  : percentage === null
                    ? t("assetsUi.loading")
                    : percentage + "%"}
            </span>
            {percentage !== null && (
              <div
                className="mq-render-track"
                role="progressbar"
                aria-label={task.file.name}
                aria-valuenow={percentage}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div style={{ transform: `scaleX(${percentage / 100})` }} />
              </div>
            )}
          </>
        )}
      </div>
      {!registering && (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={label}
                onClick={onCancel}
                className="text-muted-foreground hover:bg-chrome-hover hover:text-foreground focus-visible:ring-ring/60 absolute top-1 right-1 grid size-8 place-items-center rounded-full outline-none focus-visible:ring-2"
              />
            }
          >
            <X className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
