import { Columns2, ChevronsLeftRight, Pause, Play, Film } from "lucide-react";
import { useState, useRef, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";

import { ChromeButton, ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { MediaPreview } from "@/components/canvas/media-preview";
import { OptionSelect } from "@/components/option-select";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { PreviewItem } from "@/utils/canvas/preview-items";

/** 打开时以刚定位的画面为左图。已删除的素材随节点快照自然退出可选项。 */
export function ShotCompare({ images, currentId }: { images: PreviewItem[]; currentId?: string }) {
  const { t } = useTranslation("editor");
  const video = images[0]?.mediaType === "video";
  const title = video ? t("agent:growth.sync") : t("shotStrip.compare");
  if (images.length < 2) return null;

  return (
    <Dialog>
      <ChromeTooltip label={title}>
        <DialogTrigger render={<ChromeButton aria-label={title} />}>
          {video ? <Film /> : <Columns2 />}
        </DialogTrigger>
      </ChromeTooltip>
      <DialogContent
        variant="chrome"
        className="max-h-[92dvh] w-[min(94vw,66rem)] gap-3 overflow-y-auto sm:max-w-none"
      >
        <DialogTitle>{title}</DialogTitle>
        <CompareFrames images={images} currentId={currentId} />
      </DialogContent>
    </Dialog>
  );
}

/** 对齐两图的显示区域，用裁切露出右图，保留各自的原始画幅。 */
function CompareFrames({ images, currentId }: { images: PreviewItem[]; currentId?: string }) {
  const { t } = useTranslation("editor");
  const [leftId, setLeftId] = useState(currentId);
  const [rightId, setRightId] = useState<string>();

  const left = images.find((item) => item.id === leftId) ?? images[0]!;
  const right =
    images.find((item) => item.id === rightId && item.id !== left.id) ??
    images.find((item) => item.id !== left.id)!;
  const options = images.map((image, i) => ({
    value: image.id,
    label: image.label || t("shotStrip.frame", { index: i + 1 }),
  }));
  const picker = (item: PreviewItem, opposite: PreviewItem, side: "left" | "right") => (
    <OptionSelect
      aria-label={t(`shotStrip.${side}`)}
      value={item.id}
      onValueChange={(id) => {
        const otherId = id === opposite.id ? item.id : opposite.id;
        setLeftId(side === "left" ? id : otherId);
        setRightId(side === "right" ? id : otherId);
      }}
      options={options}
    />
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {picker(left, right, "left")}
        {picker(right, left, "right")}
      </div>

      {left.mediaType === "video" ? (
        <SyncedVideos key={JSON.stringify([left.src, right.src])} left={left} right={right} />
      ) : (
        <Wipe left={left} right={right} />
      )}
    </>
  );
}

export function Wipe({ left, right }: { left: PreviewItem; right: PreviewItem }) {
  const { t } = useTranslation("editor");
  const [position, setPosition] = useState(50);
  return (
    <div className="bg-stage relative aspect-video max-h-[calc(100dvh-10rem)] w-full overflow-hidden rounded-xl has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-node-ring">
      <MediaPreview mode="full" src={right.src} alt={right.label} draggable={false} />
      <div
        data-slot="wipe"
        className="bg-stage absolute inset-0"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        <MediaPreview mode="full" src={left.src} alt={left.label} draggable={false} />
      </div>
      <div
        aria-hidden
        className="bg-on-stage pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 shadow-sm"
        style={{ left: `${position}%` }}
      >
        <span className="bg-chrome text-foreground absolute top-1/2 left-1/2 grid size-9 -translate-1/2 place-items-center rounded-full shadow-lg">
          <ChevronsLeftRight className="size-5" />
        </span>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        aria-label={t("shotStrip.divider")}
        value={position}
        onChange={(e) => setPosition(e.target.valueAsNumber)}
        className="absolute inset-0 size-full cursor-ew-resize touch-none appearance-none opacity-0 [&::-webkit-slider-thumb]:size-px [&::-webkit-slider-thumb]:appearance-none [&::-moz-range-thumb]:size-px"
      />
    </div>
  );
}

/** 两版从同一个时刻开始，共用较短片长。任意一侧停止或卡住时避免另一侧继续跑。 */
export function SyncedVideos({ left, right }: { left: PreviewItem; right: PreviewItem }) {
  const { t } = useTranslation("agent");
  const first = useRef<HTMLVideoElement>(null);
  const second = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [state, setState] = useState<"paused" | "starting" | "playing" | "buffering" | "error">(
    "paused",
  );
  const generation = useRef(0);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const playing = state === "playing" || state === "starting";
  const pause = useCallback(
    (reason: "paused" | "error" | "buffering" = "paused") => {
      invalidate();
      first.current?.pause();
      second.current?.pause();
      setState(reason);
    },
    [invalidate],
  );
  useEffect(() => {
    const a = first.current,
      b = second.current;
    const hide = () => {
      if (document.hidden) pause();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      invalidate();
      document.removeEventListener("visibilitychange", hide);
      if (a && !a.paused) a.pause();
      if (b && !b.paused) b.pause();
    };
  }, [pause, invalidate]);
  const ready = () => {
    const until = Math.min(first.current?.duration ?? 0, second.current?.duration ?? 0);
    setDuration(Number.isFinite(until) && until > 0 ? until : 0);
  };
  const seek = (value: number) => {
    if (!first.current || !second.current) return;
    first.current.currentTime = value;
    second.current.currentTime = value;
    setTime(value);
  };
  const toggle = async () => {
    const a = first.current,
      b = second.current;
    if (!a || !b) return;
    if (playing) {
      pause();
      return;
    }
    const ticket = ++generation.current;
    setState("starting");
    seek(a.ended || b.ended || time >= duration ? 0 : time);
    try {
      await Promise.all([a.play(), b.play()]);
      if (ticket === generation.current) setState("playing");
    } catch {
      if (ticket === generation.current) pause("error");
    }
  };
  const follow = () => {
    const a = first.current,
      b = second.current;
    if (!a || !b || !duration || !playing) return;
    if (a.currentTime >= duration) {
      pause();
      seek(duration);
      return;
    }
    setTime(a.currentTime);
    if (!b.seeking && Math.abs(a.currentTime - b.currentTime) > 0.12) b.currentTime = a.currentTime;
  };
  const video = (clip: PreviewItem, side: "A" | "B") => (
    <div className="relative min-w-0">
      <video
        aria-label={side}
        ref={side === "A" ? first : second}
        muted
        playsInline
        preload="metadata"
        src={clip.src}
        onLoadedMetadata={ready}
        onDurationChange={ready}
        onTimeUpdate={side === "A" ? follow : undefined}
        onEnded={() => {
          pause();
          seek(duration);
        }}
        onWaiting={() => {
          if (state === "playing") pause("buffering");
        }}
        onError={() => pause("error")}
        onPause={() => {
          if (state === "playing" && (first.current?.paused || second.current?.paused)) pause();
        }}
        className="bg-stage aspect-video max-h-[calc(92dvh-12rem)] w-full rounded-lg object-contain max-sm:portrait:max-h-[calc(46dvh-6rem)]"
      />
      <span className="bg-stage/75 text-on-stage absolute top-2 left-2 rounded-md px-1.5 py-0.5 text-xs font-semibold">
        {side}
      </span>
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 max-sm:portrait:grid-cols-1">
        {video(left, "A")}
        {video(right, "B")}
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="bg-foreground text-background grid size-9 shrink-0 place-items-center rounded-full disabled:opacity-40"
          aria-label={t(playing ? "growth.pause" : "growth.play")}
          onClick={() => void toggle()}
          disabled={!duration}
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <input
          type="range"
          min={0}
          max={duration}
          step="0.01"
          value={time}
          disabled={!duration}
          className="accent-foreground h-8 min-w-0 flex-1"
          aria-label={t("growth.seek")}
          onChange={(e) => {
            if (playing || state === "buffering") pause();
            seek(e.target.valueAsNumber);
          }}
        />
        <span className="text-muted-foreground text-xs tabular-nums">
          {time.toFixed(1)} / {duration.toFixed(1)} s
        </span>
      </div>
      {state === "buffering" && (
        <p role="status" className="text-muted-foreground text-xs">
          {t("growth.buffering")}
        </p>
      )}
      {state === "error" && (
        <p role="alert" className="text-destructive text-xs">
          {t("growth.mediaError")}
        </p>
      )}
    </div>
  );
}
