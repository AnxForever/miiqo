import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleX, Download, Film, Loader2, Maximize2, Play, RotateCcw } from "lucide-react";

import type { Project, Script } from "@/api/marketing/type";
import { ChromeButton, ChromePill } from "@/components/canvas/chrome/chrome";
import { moveChoice } from "@/lib/choice-keys";
import { PendingPlaceholder } from "@/components/generation-placeholder";
import { CreditAmount } from "@/components/credit-mark";
import { TaskIdTag } from "@/components/task-id-tag";
import { VideoPlayer } from "@/components/video-player";
import { cn } from "@/lib/utils";
import { useWorkbenchStore, type WorkbenchControls } from "@/store/marketing-workbench";
import { useMarketingOptions } from "@/hooks/use-marketing-options";
import {
  failedTaskRef,
  scriptStatusLabel,
  roundAspect,
  scriptRenderState,
} from "@/utils/marketing/script";
import { scriptDuration } from "@/utils/marketing/workbench";

import { useRenderProgress, useSelectedOutput, useWorkbenchTarget } from "./hooks";
import type { MarketingActions } from "./use-actions";

/** 舞台中央的状态卡：未出片、出片中、重写中、失败、轮次失败、写脚本中 */
function StateCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid max-w-sm justify-items-center gap-3 px-6 text-center text-[13.5px]">
      {children}
    </div>
  );
}

/** 未出片脚本在舞台上的样子 */
function ScriptState({
  script,
  aspect,
  available,
  actions,
}: {
  script: Script;
  /** 成片画幅（宽、高）：出片中的画框按它画 */
  aspect: [number, number];
  available: number | null;
  actions: MarketingActions;
}) {
  const { t } = useTranslation("home");
  const pending = useRenderProgress(script);
  const render = scriptRenderState(script, available);
  const rendering = actions.busy[`render:${script.id}`];
  const renderButton = (label: string, icon: React.ReactNode) => (
    <button
      type="button"
      disabled={render.disabled || rendering || !!actions.narrations[script.id]}
      title={render.reason || undefined}
      onClick={() => void actions.render(script)}
      className="bg-foreground text-background focus-visible:ring-ring/50 inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-medium outline-none transition-opacity hover:opacity-90 focus-visible:ring-3 disabled:opacity-40"
    >
      {rendering ? <Loader2 className="size-4 motion-safe:animate-spin" /> : icon}
      {label}
      <CreditAmount className="opacity-70">{script.renderCredits}</CreditAmount>
    </button>
  );

  if (script.status === "rendering") {
    return (
      <div data-slot="marketing-rendering" className="mq-output-frame" style={frameSize(aspect)}>
        <PendingPlaceholder {...pending} className="size-full rounded-[inherit]" />
      </div>
    );
  }
  if (script.status === "rewriting") {
    return (
      <StateCard>
        <Loader2 className="size-7 motion-safe:animate-spin" />
        <b>{t("marketingPage.rewriting")}</b>
      </StateCard>
    );
  }
  if (script.status === "failed") {
    return (
      <StateCard>
        <CircleX className="text-destructive size-7" />
        <b>{t("marketingPage.renderFailed")}</b>
        <span className="text-muted-foreground">
          {script.error || t("marketingPage.unknownReason")}
        </span>
        <TaskIdTag id={failedTaskRef(script)} />
        {renderButton(t("marketingPage.retry"), <RotateCcw className="size-4" />)}
      </StateCard>
    );
  }
  return (
    <StateCard>
      <Film className="text-muted-foreground size-7" />
      <b className="text-[15px]">{script.title}</b>
      {renderButton(t("marketingPage.render"), <Play className="size-4" />)}
      {render.disabled && render.reason && (
        <span className="text-destructive text-[12.5px]">{render.reason}</span>
      )}
    </StateCard>
  );
}

/** 同一套尺寸约束同时适配横片、竖片与可拖动的预览区。 */
function frameSize([width, height]: [number, number]) {
  return {
    aspectRatio: `${width} / ${height}`,
    width: `min(100cqw, ${(100 * width) / height}cqh)`,
  };
}

/** 中间栏共用一个播放器，检查器里的镜头、参考片和键盘通过同一组控制定位。 */
export function Stage({
  project,
  available,
  actions,
}: {
  project: Project;
  available: number | null;
  actions: MarketingActions;
}) {
  const { t } = useTranslation("home");
  const { round, selection, script } = useWorkbenchTarget(project.id);
  const { angles } = useMarketingOptions();

  const viewRef = useRef<HTMLDivElement>(null);
  /**
   * 共享播放器里正在播放的 video 元素（停在封面时为 null）。元素放在 ref 里（要直接设 currentTime、play），
   * 挂上 / 卸下时让计数器加一，依赖它的副作用随之重新执行。
   */
  const mainElRef = useRef<HTMLVideoElement | null>(null);
  const [mainTick, setMainTick] = useState(0);
  const onMainVideo = useCallback((el: HTMLVideoElement | null) => {
    mainElRef.current = el;
    setMainTick((n) => n + 1);
  }, []);
  /** 让停在封面的播放器开始播放：数值一变就开始（见 VideoPlayer 的 playSignal） */
  const [mainSignal, setMainSignal] = useState(0);

  const { takes, index, output, fileName, label } = useSelectedOutput(project, script, angles);
  const isRef = selection === "ref";
  const mainSrc = (isRef ? round?.refVideo?.url : output?.url) ?? "";
  const downloading = !!actions.busy[`download:${mainSrc}`];
  const downloadLabel = downloading ? t("marketingPage.downloading") : label;
  const pending = useRenderProgress(script);
  const [w, h] = round ? roundAspect(round.settings) : [9, 16];

  const mainTotal = isRef
    ? (round?.refVideo?.duration ?? round?.reverse?.shots.at(-1)?.end ?? 0)
    : script
      ? scriptDuration(script)
      : 0;

  /** 把 video 的时间与播放状态写进 store；播放时逐帧更新，让播放头顺滑。video 挂上时先执行待跳转 */
  useEffect(() => {
    const { setClock } = useWorkbenchStore.getState();
    const mainEl = mainElRef.current;
    if (!mainEl) {
      setClock(useWorkbenchStore.getState().time, false);
      return;
    }
    const video = mainEl;
    let frame = 0;
    const sync = () => setClock(video.currentTime, !video.paused && !video.ended);
    const loop = () => {
      sync();
      if (!video.paused) frame = requestAnimationFrame(loop);
    };
    const onPlay = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(loop);
    };
    const onMeta = () => {
      const pending = useWorkbenchStore.getState().pendingSeek;
      if (pending !== null) {
        video.currentTime = pending;
        useWorkbenchStore.getState().setPendingSeek(null);
      }
      sync();
    };
    const events: [string, () => void][] = [
      ["play", onPlay],
      ["pause", sync],
      ["ended", sync],
      ["seeked", sync],
      ["timeupdate", sync],
      ["loadedmetadata", onMeta],
    ];
    events.forEach(([name, fn]) => video.addEventListener(name, fn));
    if (video.readyState >= 1) onMeta();
    if (!video.paused) onPlay();
    return () => {
      cancelAnimationFrame(frame);
      events.forEach(([name, fn]) => video.removeEventListener(name, fn));
    };
  }, [mainTick]);

  /** 视频已就绪时又来了一次待跳转（比如在原片上又点了一次「参考 n」） */
  const pendingSeek = useWorkbenchStore((state) => state.pendingSeek);
  // 从脚本切到参考片时共享播放器仍停在封面，先挂载视频才能收到 loadedmetadata。
  useEffect(() => {
    if (pendingSeek !== null && mainSrc && !mainElRef.current) setMainSignal((n) => n + 1);
  }, [mainSrc, pendingSeek]);
  useEffect(() => {
    const mainEl = mainElRef.current;
    if (pendingSeek === null || !mainEl || mainEl.readyState < 1) return;
    mainEl.currentTime = pendingSeek;
    useWorkbenchStore.getState().setPendingSeek(null);
    void mainEl.play().catch(() => {});
  }, [pendingSeek, mainTick]);

  /** 跳到时间 t：播放器还停在封面时先记下位置并让它开始播放，video 挂上后再跳 */
  const seek = useCallback((t: number, play = true) => {
    const video = mainElRef.current;
    if (!video) {
      if (useWorkbenchStore.getState().pendingSeek === Math.max(0, t)) setMainSignal((n) => n + 1);
      useWorkbenchStore.getState().setPendingSeek(Math.max(0, t));
      return;
    }
    video.currentTime = Math.max(0, t);
    if (play) void video.play().catch(() => {});
    useWorkbenchStore.getState().setClock(video.currentTime, !video.paused);
  }, []);
  useEffect(() => {
    if (!mainSrc) {
      useWorkbenchStore.getState().setControls(null);
      return;
    }
    const controls: WorkbenchControls = {
      seek,
      toggle: () => {
        const video = mainElRef.current;
        if (!video) {
          setMainSignal((n) => n + 1);
          return;
        }
        if (video.paused) void video.play().catch(() => {});
        else video.pause();
      },
      pause: () => mainElRef.current?.pause(),
      fullscreen: () => {
        const view = viewRef.current;
        if (!view) return;
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        else void view.requestFullscreen?.().catch(() => {});
      },
    };
    useWorkbenchStore.getState().setControls(controls);
    return () => useWorkbenchStore.getState().setControls(null);
  }, [mainSrc, seek]);

  if (!round) return <section className={STAGE_CLASS} />;

  // —— 轮次级状态 ——
  let view: React.ReactNode = null;
  if (round.status === "failed" || round.status === "canceled") {
    const failedStep = round.steps.find((step) => step.status === "failed");
    view = (
      <StateCard>
        <CircleX
          className={cn(
            "size-7",
            round.status === "failed" ? "text-destructive" : "text-muted-foreground",
          )}
        />
        <b>
          {round.status === "failed"
            ? round.error || t("marketingPage.scriptFailed")
            : t("marketingPage.canceled")}
        </b>
        <span className="text-muted-foreground">{t("marketingPage.refunded")}</span>
        {round.status === "failed" && failedStep && (
          <button
            type="button"
            disabled={actions.busy[`step:${failedStep.id}`]}
            onClick={() => void actions.retryStep(failedStep.id)}
            className="bg-foreground text-background inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-medium disabled:opacity-40"
          >
            <RotateCcw className="size-4" />
            {t("marketingPage.retry")}
          </button>
        )}
      </StateCard>
    );
  } else if (!mainSrc) {
    if (script)
      view = (
        <ScriptState script={script} aspect={[w, h]} available={available} actions={actions} />
      );
    else if (round.status === "scripting") {
      view = (
        <StateCard>
          <Loader2 className="text-status-running size-7 motion-safe:animate-spin" />
          <b>{round.stage || t("marketingPage.scripting")}</b>
        </StateCard>
      );
    }
  }

  const playable = !!mainSrc && !view;
  const previous = script && script.status !== "done";
  return (
    <section data-slot="marketing-stage" className={STAGE_CLASS}>
      {playable && (
        <div className="flex min-w-0 items-center gap-2 px-3 pt-3 max-lg:px-2 max-lg:pt-2">
          {takes.length > 1 ? (
            <ChromePill
              role="radiogroup"
              onKeyDown={moveChoice}
              className="h-9 min-w-0 overflow-x-auto shadow-none [scrollbar-width:none]"
              aria-label={t("marketingPage.outputSelection")}
            >
              {takes.map((item, i) => (
                <ChromeButton
                  key={item.id}
                  role="radio"
                  aria-checked={index === i}
                  tabIndex={index === i ? 0 : -1}
                  active={index === i}
                  onClick={() => {
                    if (index !== i) useWorkbenchStore.getState().setTake(i);
                  }}
                  className={cn(
                    "text-xs",
                    index === i && "bg-beam/12 text-beam ring-beam/20 ring-1",
                  )}
                >
                  {t("marketingPage.outputNumber", { number: i + 1 })}
                </ChromeButton>
              ))}
            </ChromePill>
          ) : (
            <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 pl-1.5 text-xs font-medium">
              <Film className="size-4 shrink-0" />
              <span className="truncate">
                {isRef
                  ? t("marketingPage.sourceVideo")
                  : previous
                    ? t("marketingPage.previousTake")
                    : script?.title}
              </span>
            </span>
          )}
          <ChromePill className="ml-auto h-9 shrink-0 shadow-none">
            {typeof document !== "undefined" && document.fullscreenEnabled && (
              <ChromeButton
                aria-label={t("marketingPage.showFullscreen")}
                title={t("marketingPage.showFullscreen")}
                onClick={() => useWorkbenchStore.getState().controls?.fullscreen()}
              >
                <Maximize2 />
              </ChromeButton>
            )}
            <ChromeButton
              aria-label={downloadLabel}
              title={downloadLabel}
              disabled={downloading}
              aria-busy={downloading}
              onClick={() => void actions.download(mainSrc, fileName)}
            >
              {downloading ? <Loader2 className="motion-safe:animate-spin" /> : <Download />}
              <span className="text-xs">{t("marketingPage.download")}</span>
            </ChromeButton>
          </ChromePill>
        </div>
      )}
      {playable && previous && (
        <div
          role="status"
          className={cn(
            "mx-3 mt-2 flex items-center justify-center gap-2 text-xs",
            script.status === "failed" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          <span className="truncate">
            {script.status === "rendering"
              ? pending.progress === null
                ? pending.title
                : t("marketingPage.renderProgress", { pct: pending.progress })
              : scriptStatusLabel(script.status)}
            {script.status === "failed" && script.error && ` · ${script.error}`}
          </span>
          {script.status === "failed" && <TaskIdTag id={failedTaskRef(script)} />}
        </div>
      )}

      <div
        ref={viewRef}
        className="mq-output-view relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 [container-type:size] max-lg:p-2 [&:fullscreen]:bg-black [&:fullscreen]:p-0"
      >
        {view}
        {playable && (
          <figure className="mq-output-frame bg-black shadow-lg" style={frameSize([w, h])}>
            <VideoPlayer
              key={mainSrc}
              src={mainSrc}
              posterUrl={output?.posterUrl}
              durationMs={mainTotal * 1000}
              onVideo={onMainVideo}
              playSignal={mainSignal}
            />
          </figure>
        )}
      </div>
    </section>
  );
}

const STAGE_CLASS =
  "bg-chrome ring-chrome-border flex min-h-0 flex-col overflow-hidden rounded-[28px] ring-1 backdrop-blur-xl max-lg:rounded-[20px]";
