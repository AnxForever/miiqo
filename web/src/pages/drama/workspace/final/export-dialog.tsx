import {
  Check,
  CircleCheck,
  CircleX,
  Download,
  ExternalLink,
  Loader2,
  RotateCcw,
  TriangleAlert,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { AssetDto } from "@/api/asset/type";
import type { ExportSpec } from "@/api/drama/type";
import board from "@/assets/auth/board.webp";
import failedPose from "@/assets/auth/fail.webp";
import jump from "@/assets/auth/jump.webp";
import { DialogSession } from "@/components/dialog-session";
import { GenerationMotion } from "@/components/miiqo/generation-motion";
import { Segmented } from "@/components/timeline-editor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  isRunning,
  overallProgress,
  specSize,
  stepStates,
  type ExportPhase,
  type ExportSummary,
  type StepState,
} from "./export-flow";
import "./export.css";

/** 导出单和进度页共用的参数。共享访问只提供已导出的文件。 */
interface ExportPanelProps {
  phase: ExportPhase;
  /** 本次合成任务上报的百分比。没有进度时传 null。 */
  composeProgress: number | null;
  summary: ExportSummary;
  fileName: string;
  ratio: string;
  fresh: boolean;
  readOnly?: boolean;
  queued?: boolean;
  blockedReason?: string | null;
  /** 作者实际导出文件的元数据，可能与查看者按片段还原的时间线不同。 */
  finalAsset?: Pick<AssetDto, "width" | "height" | "durationMs" | "thumbnailUrl"> | null;
  spec: ExportSpec;
  onSpecChange: (spec: ExportSpec) => void;
  onStart: () => void;
  onRetry: () => void;
  /** 断开重连后仅同步已有结果。 */
  onRefresh?: () => Promise<void>;
  onReset?: () => void;
  onDownload: () => void;
  onClose: () => void;
}

export function ExportDialog({
  open,
  onOpenChange,
  title,
  ...panel
}: ExportPanelProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
}) {
  const { t } = useTranslation("timeline");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="mq-export bg-card text-foreground flex max-h-[92dvh] min-w-0 flex-col gap-0 overflow-hidden rounded-[26px] p-0 shadow-2xl motion-reduce:animate-none sm:max-w-[31rem]"
      >
        <header className="flex shrink-0 items-start justify-between gap-3 px-5 pt-5 sm:px-6">
          <div className="min-w-0">
            <DialogTitle className="text-xl font-semibold tracking-tight">
              {t(panel.readOnly ? "export.download" : "export.title")}
            </DialogTitle>
            <DialogDescription className="mt-1 truncate text-sm" title={title}>
              {title}
            </DialogDescription>
          </div>
          <DialogClose
            className="hover:bg-muted focus-visible:ring-ring grid size-10 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2"
            aria-label={t("export.close")}
          >
            <X size={18} />
          </DialogClose>
        </header>
        <DialogSession open={open}>
          <ExportPanel {...panel} />
        </DialogSession>
      </DialogContent>
    </Dialog>
  );
}

export function ExportPanel(props: ExportPanelProps) {
  return props.phase.kind === "idle" ? <ReadyView {...props} /> : <ProgressView {...props} />;
}

/** 使用真实封面。没有缩略图时显示米可兔的打板静帧。 */
function Poster({ src, duration }: { src?: string | null; duration?: number | null }) {
  const [broken, setBroken] = useState<string | null>(null);
  const seconds = duration ? Math.round(duration / 1000) : 0;
  const stamp = [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return (
    <div className="mq-export-poster">
      {src && broken !== src ? (
        <img className="size-full object-cover" onError={() => setBroken(src)} src={src} alt="" />
      ) : (
        <img className="h-[88%] w-auto object-contain" src={board} alt="" />
      )}
      {!!duration && (
        <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-xs text-white">
          {stamp}
        </span>
      )}
    </div>
  );
}

function ReadyView({
  summary,
  fileName,
  ratio,
  fresh,
  readOnly,
  finalAsset,
  spec,
  onSpecChange,
  blockedReason,
  onStart,
  onClose,
}: ExportPanelProps) {
  const { t } = useTranslation("timeline");
  const parts = readOnly
    ? []
    : [
        t("export.main", { n: summary.main }),
        ...(["overlay", "audio", "text"] as const)
          .filter((key) => summary[key] > 0)
          .map((key) => t(`export.${key}`, { n: summary[key] })),
      ];
  const knownSize =
    finalAsset?.width && finalAsset.height ? finalAsset.width + " × " + finalAsset.height : null;
  const thumb = (fresh && finalAsset?.thumbnailUrl) || (!readOnly && summary.posterUrl) || null;
  const length = readOnly ? finalAsset?.durationMs : summary.durationMs;
  return (
    <>
      <div className="mq-export-body">
        <div className="mq-export-summary">
          <Poster src={thumb} duration={length} />
          <div className="min-w-0">
            <p
              className="line-clamp-2 text-[15px] leading-snug font-semibold wrap-anywhere"
              title={fileName}
            >
              {fileName}
            </p>
            <p className="text-muted-foreground mt-1.5 text-[13px] leading-relaxed tabular-nums">
              {readOnly ? knownSize : ratio}
              {readOnly ? null : " · MP4 · H.264 · AAC"}
            </p>
            {parts.length > 0 && (
              <p className="text-muted-foreground text-[13px] leading-relaxed">
                {parts.join(" · ")}
              </p>
            )}
          </div>
        </div>
        {!readOnly && <SpecSettings spec={spec} ratio={ratio} onChange={onSpecChange} />}
        {(fresh || readOnly) && (
          <p className="bg-status-success/10 flex items-start gap-2 rounded-xl px-3 py-2.5 text-[13px] leading-5">
            <CircleCheck aria-hidden className="text-status-success mt-0.5 size-4 shrink-0" />
            {t(readOnly ? "export.author" : "export.reuse")}
          </p>
        )}
        {!readOnly && !fresh && summary.skipped.length > 0 && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2.5 text-[13px] leading-5 text-amber-900 dark:text-amber-200">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t("export.skipped", { shots: summary.skipped.join(t("export.separator")) })}
          </p>
        )}
      </div>
      {blockedReason && (
        <p role="alert" className="px-5 pb-2 text-sm text-destructive">
          {blockedReason}
        </p>
      )}
      <Footer>
        <Button variant="ghost" onClick={onClose}>
          {t("export.cancel")}
        </Button>
        <Button disabled={!!blockedReason} onClick={onStart}>
          <Download aria-hidden />
          {t(readOnly ? "export.download" : "export.export")}
        </Button>
      </Footer>
    </>
  );
}

function SpecSettings({
  spec,
  ratio,
  onChange,
}: {
  spec: ExportSpec;
  ratio: string;
  onChange: (spec: ExportSpec) => void;
}) {
  const { t } = useTranslation("timeline");
  const row = (label: string, extra: string, control: ReactNode) => (
    <div className="mq-export-setting">
      <div className="flex justify-between gap-2 text-sm font-medium">
        <span>{label}</span>
        <span className="text-muted-foreground text-[13px] font-normal tabular-nums">{extra}</span>
      </div>
      {control}
    </div>
  );
  return (
    <section role="group" aria-label={t("export.settings")} className="grid gap-3.5">
      {row(
        t("export.resolution"),
        specSize(spec, ratio),
        <Segmented<"720" | "1080" | "1440">
          label={t("export.resolution")}
          value={String(spec.shortSide) as "720" | "1080" | "1440"}
          options={[
            { value: "720", label: "720P" },
            { value: "1080", label: "1080P" },
            { value: "1440", label: "2K" },
          ]}
          disabled={false}
          onChange={(v) => onChange({ ...spec, shortSide: Number(v) as ExportSpec["shortSide"] })}
        />,
      )}
      {row(
        t("export.fps"),
        "fps",
        <Segmented<"24" | "25" | "30">
          label={t("export.fps")}
          value={String(spec.fps) as "24" | "25" | "30"}
          options={[
            { value: "24", label: "24" },
            { value: "25", label: "25" },
            { value: "30", label: "30" },
          ]}
          disabled={false}
          onChange={(v) => onChange({ ...spec, fps: Number(v) as ExportSpec["fps"] })}
        />,
      )}
      {row(
        t("export.quality"),
        t(
          spec.quality === "best"
            ? "export.larger"
            : spec.quality === "standard"
              ? "export.smaller"
              : "export.recommended",
        ),
        <Segmented<ExportSpec["quality"]>
          label={t("export.quality")}
          value={spec.quality}
          options={[
            { value: "standard", label: t("export.standard") },
            { value: "high", label: t("export.high") },
            { value: "best", label: t("export.best") },
          ]}
          disabled={false}
          onChange={(quality) => onChange({ ...spec, quality })}
        />,
      )}
    </section>
  );
}

function ProgressView({
  phase,
  composeProgress,
  queued,
  onRefresh,
  onReset,
  readOnly,
  fileName,
  onRetry,
  onDownload,
  onClose,
}: ExportPanelProps) {
  const { t } = useTranslation("timeline");
  const [refreshing, setRefreshing] = useState(false);
  if (phase.kind === "idle") return null;
  const percent = overallProgress(phase, composeProgress);
  const states = stepStates(phase);
  const running = isRunning(phase);
  const failed = phase.kind === "failed";
  const done = phase.kind === "done";
  const direct = "direct" in phase && phase.direct;
  const downloadFailed = failed && phase.at === "downloading";
  const step = phase.kind === "composing" ? (queued ? "queued" : "running") : "finalizing";
  const title =
    step === "queued"
      ? t("export.queued")
      : done && direct
        ? t("export.started")
        : t(`export.${phase.kind}`);
  const labels = [t("export.stepSave"), t("export.stepRender"), t("export.stepDownload")];
  return (
    <>
      <div className="mq-export-body">
        <div className="mq-export-status">
          {done || failed ? (
            <img
              src={done ? jump : failedPose}
              alt=""
              className="size-[76px] shrink-0 object-contain"
            />
          ) : (
            <GenerationMotion media="video" phase={step} />
          )}
          <div className="min-w-0 flex-1" role={failed ? "alert" : "status"}>
            <p className="text-base font-semibold">{title}</p>
            <p className="text-muted-foreground mt-1 text-[13px] leading-relaxed wrap-anywhere">
              {failed ? phase.message : fileName}
            </p>
            {downloadFailed && phase.url && (
              <a
                href={phase.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-sm underline underline-offset-4"
              >
                {t("export.openFile")}
                <ExternalLink aria-hidden size={13} />
              </a>
            )}
          </div>
          {percent !== null && (
            <span className="text-2xl font-semibold tabular-nums">{percent}%</span>
          )}
        </div>
        {!failed && (
          <div
            role="progressbar"
            aria-label={t("export.progress")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent ?? undefined}
            aria-valuetext={percent === null ? title : undefined}
            className="mq-export-track"
          >
            <div
              className={cn(done ? "bg-status-success" : "bg-primary")}
              style={percent === null ? undefined : { transform: `scaleX(${percent / 100})` }}
            />
          </div>
        )}
        {onRefresh && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p className="text-muted-foreground flex-1 basis-44">{t("cut.reconnect")}</p>
            <Button
              variant="outline"
              disabled={refreshing}
              className="rounded-full"
              onClick={() => {
                setRefreshing(true);
                void onRefresh().finally(() => setRefreshing(false));
              }}
            >
              {refreshing && <Loader2 className="motion-safe:animate-spin" />}
              {t("cut.reloadResult")}
            </Button>
          </div>
        )}
        <ol className="grid gap-1">
          {labels.map((label, index) =>
            direct && index !== 2 ? null : (
              <StepRow key={label} label={label} state={states[index]} />
            ),
          )}
        </ol>
      </div>
      <Footer>
        {running && (
          <Button variant="outline" onClick={onClose}>
            {t("export.background")}
          </Button>
        )}
        {done && (
          <>
            <Button variant="ghost" onClick={onDownload}>
              <Download />
              {t("export.again")}
            </Button>
            <Button onClick={onClose}>{t("export.finish")}</Button>
          </>
        )}
        {failed && (
          <>
            <Button variant="ghost" onClick={readOnly ? onClose : (onReset ?? onClose)}>
              {t(!readOnly && onReset ? "export.back" : "export.close")}
            </Button>
            <Button onClick={onRetry}>
              <RotateCcw />
              {t(downloadFailed ? "export.retryFile" : "cut.retry")}
            </Button>
          </>
        )}
      </Footer>
    </>
  );
}

function StepRow({ label, state }: { label: string; state: StepState }) {
  return (
    <li
      data-state={state}
      className={cn(
        "flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm",
        state === "active" && "bg-chrome-hover font-semibold",
        state === "pending" && "text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full",
          state === "done" && "bg-status-success/15 text-status-success",
          state === "pending" && "ring-chrome-border ring-1",
          state === "failed" && "text-destructive",
        )}
      >
        {state === "done" && <Check size={14} />}
        {state === "active" && <Loader2 className="size-4 motion-safe:animate-spin" />}
        {state === "failed" && <CircleX size={17} />}
      </span>
      {label}
    </li>
  );
}
function Footer({ children }: { children: ReactNode }) {
  return <div className="mq-export-actions">{children}</div>;
}
