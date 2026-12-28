import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Logo } from "@/components/brand/logo";
import { FileCheck2, RefreshCw } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { checkGenerationFiling } from "@/api/generation-task";
import type { FilingBatch } from "@/api/virtual-human/filing-batch";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TaskNodeModel } from "@/hooks/use-task-node";
import { DURATION, EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import {
  isCanvasFilingRequired,
  type CanvasFilingImage,
} from "@/utils/virtual-human/canvas-filing";
import { useCanvasFiling } from "./canvas-filing";

const labels = {
  checking: "filing.checkingState",
  missing: "filing.missingChannel",
  pending: "assetsUi.filingStates.pending",
  processing: "assetsUi.filingStates.pending",
  failed: "filing.pickFailed",
  unavailable: "filing.unavailableImage",
  target_changed: "filing.changed",
} as const;

function stateLabel(state: string | undefined) {
  if (state === undefined) return labels.checking;
  if (Object.hasOwn(labels, state)) return labels[state as keyof typeof labels];
  return undefined;
}

function isFilingPending(state?: string) {
  return state === "pending" || state === "processing";
}

function hasFilingRecord(state?: string) {
  return isFilingPending(state) || state === "failed" || state === "target_changed";
}

export function useVideoRefFiling(
  vm: TaskNodeModel,
  filing: ReturnType<typeof useVideoFiling>,
  requiredRefs: string[],
  enabled: boolean,
) {
  const { t } = useTranslation("editor");
  const canvasFiling = useCanvasFiling();
  if (!enabled) return undefined;
  return new Map(
    vm.filingImages.flatMap((image) => {
      const state = filing.check?.images.find((item) => item.asset_id === image.id)?.state;
      const required = isCanvasFilingRequired(image, requiredRefs);
      if (!filing.check?.supported && !required) return [];
      const status =
        state === "active"
          ? { label: t("filing.channelReady"), tone: "ready" as const }
          : isFilingPending(state)
            ? { label: t("assetsUi.filingStates.pending"), tone: "pending" as const }
            : required || hasFilingRecord(state)
              ? {
                  label: filing.checkFailed
                    ? t("filing.checkUnavailable")
                    : t(stateLabel(state) ?? "filing.unsupported"),
                  tone: "attention" as const,
                }
              : undefined;
      const action =
        state === "missing" && canvasFiling
          ? {
              label: t("filing.fileImage"),
              run: () => startVideoFiling(canvasFiling, vm, filing, [image]),
            }
          : hasFilingRecord(state) && canvasFiling
            ? { label: t("filing.viewHistory"), run: () => canvasFiling.show(image.id) }
            : undefined;
      return image.keys.map((key) => [key, { status, action }] as const);
    }),
  );
}

export function getUnfiledVideoImages<T extends { id: string }>(
  images: T[],
  check?: { images: { asset_id: string; state: string }[] },
) {
  return images.filter((image) => {
    const state = check?.images.find((item) => item.asset_id === image.id)?.state;
    return state !== undefined && Object.hasOwn(labels, state);
  });
}

export function startVideoFiling(
  canvasFiling: NonNullable<ReturnType<typeof useCanvasFiling>>,
  vm: TaskNodeModel,
  filing: ReturnType<typeof useVideoFiling>,
  images: CanvasFilingImage[],
) {
  if (!filing.check?.supported || images.length === 0) return;
  canvasFiling.start({
    ids: [...new Set(images.map((image) => image.id))],
    channel: filing.check.channel,
    modelKey: vm.modelKey,
    keepResultOpen: true,
    onAccepted: (batch: FilingBatch) => {
      const accepted = new Set(
        batch.items
          .filter((item) => item.image_id && item.state !== "skipped")
          .map((item) => item.asset_id),
      );
      vm.setFilingRequired(
        images.filter((image) => accepted.has(image.id)),
        true,
      );
      filing.reload();
    },
  });
}

export type VideoFilingState = ReturnType<typeof useVideoFiling>;

/** 没有开启备案检查时的占位状态（非视频节点、节点未选中）。 */
export const NO_VIDEO_FILING: VideoFilingState = {
  check: undefined,
  reason: undefined,
  reload: () => {},
  checkFailed: false,
};

/** 标题行徽标的外观：和图片节点的备案标识同一套小标签。 */
const BADGE_CLASS =
  "bg-popover border-border pointer-events-auto inline-flex h-[18px] flex-none items-center gap-1 rounded-sm border px-1.5 text-[11px] leading-none font-medium transition-colors hover:bg-chrome-hover focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50";

/** 核对当前引用和渠道，忽略上一组引用返回的备案状态。 */
export function useVideoFiling(
  modelKey: string | undefined,
  images: TaskNodeModel["filingImages"],
  required: string[],
) {
  const { t } = useTranslation("editor");
  const ids = [...new Set(images.map((image) => image.id))].join(",");
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    check?: Awaited<ReturnType<typeof checkGenerationFiling>>;
  }>();
  const key = JSON.stringify([modelKey, ids, version]);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  useEffect(() => {
    if (!modelKey) return;
    let active = true;
    let timer: number | undefined;
    const check = async () => {
      try {
        const data = await checkGenerationFiling(modelKey, ids ? ids.split(",") : []);
        if (!active) return;
        setResult({ key, check: data });
        if (data.images.some((image) => isFilingPending(image.state)))
          timer = window.setTimeout(() => void check(), 3000);
      } catch {
        if (active) setResult({ key });
      }
    };
    void check();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [ids, key, modelKey]);

  const loaded = result?.key === key;
  const check = loaded ? result.check : undefined;
  const blocking = images.find(
    (image) =>
      isCanvasFilingRequired(image, required) &&
      check?.images.find((item) => item.asset_id === image.id)?.state !== "active",
  );
  const reason =
    blocking &&
    (!loaded
      ? t("filing.checkingRef")
      : !check
        ? t("filing.checkUnavailable")
        : !check.supported
          ? t("filing.modelUnsupported")
          : t("filing.blockedRef", { name: blocking.label ?? t("filing.reference") }));
  return { check, reason, reload, checkFailed: loaded && !check };
}

export function VideoFiling({
  vm,
  filing,
  disabled,
}: {
  vm: TaskNodeModel;
  filing: ReturnType<typeof useVideoFiling>;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const trigger = useRef<HTMLButtonElement>(null);
  const fallbackFocus = useRef<HTMLElement | null>(null);
  const { t } = useTranslation("editor");
  const canvasFiling = useCanvasFiling();
  const reduceMotion = useReducedMotion();
  const check = filing.check;
  const unfiled = getUnfiledVideoImages(vm.filingImages, check);
  const stateOf = (id: string) => check?.images.find((item) => item.asset_id === id)?.state;
  const submittable = unfiled.filter((image) => stateOf(image.id) === "missing");
  const visibleImages = showAll ? vm.filingImages : unfiled;
  const selectedIds = selected.filter((id) => submittable.some((image) => image.id === id));

  return (
    <>
      {check?.supported && unfiled.length > 0 && canvasFiling && (
        <motion.button
          ref={trigger}
          type="button"
          aria-label={t("filing.openPending", { count: unfiled.length })}
          title={t("filing.reviewPending")}
          aria-haspopup="dialog"
          aria-expanded={open}
          disabled={disabled}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: DURATION.fast, ease: EASE_OUT }}
          onClick={(event) => {
            fallbackFocus.current = event.currentTarget.parentElement;
            setShowAll(false);
            setSelected(submittable.map((image) => image.id));
            setOpen(true);
          }}
          className={cn(BADGE_CLASS, "text-status-warning")}
        >
          <FileCheck2 className="size-3" aria-hidden="true" />
          <span className="tabular-nums">
            {t("filing.unfiledCount", { count: unfiled.length })}
          </span>
        </motion.button>
      )}
      {filing.checkFailed && vm.filingImages.length > 0 && (
        <button
          type="button"
          aria-label={t("filing.recheckRef")}
          title={t("filing.retryCheck")}
          className={cn(BADGE_CLASS, "text-muted-foreground")}
          onClick={filing.reload}
        >
          <RefreshCw className="size-3" aria-hidden="true" />
          {t("filing.unknown")}
        </button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          variant="chrome"
          finalFocus={() => trigger.current ?? fallbackFocus.current}
          className="top-auto bottom-0 flex max-h-[88svh] max-w-full translate-y-0 flex-col rounded-b-none p-5 motion-reduce:animate-none sm:top-1/2 sm:bottom-auto sm:max-h-[min(88svh,34rem)] sm:max-w-[35rem] sm:-translate-y-1/2 sm:rounded-2xl"
        >
          <DialogHeader className="flex-row items-center gap-3 pr-7">
            <Logo size={40} />
            <div>
              <DialogTitle>{t("filing.referenceTitle")}</DialogTitle>
              <DialogDescription>
                {check?.site === "cn-beijing"
                  ? t("filing.ark") + " · " + t("filing.modelChannel")
                  : check?.site === "ap-southeast-1"
                    ? "BytePlus · " + t("filing.modelChannel")
                    : t("filing.channelStatus")}
              </DialogDescription>
            </div>
          </DialogHeader>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant={!showAll ? "secondary" : "ghost"}
              aria-pressed={!showAll}
              onClick={() => setShowAll(false)}
            >
              {t("filing.toFile")} {unfiled.length}
            </Button>
            <Button
              size="sm"
              variant={showAll ? "secondary" : "ghost"}
              aria-pressed={showAll}
              onClick={() => setShowAll(true)}
            >
              {t("filing.all")} {vm.filingImages.length}
            </Button>
            {filing.checkFailed && (
              <Button size="sm" variant="ghost" onClick={filing.reload}>
                {t("filing.checkAgain")}
              </Button>
            )}
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto py-2">
            {visibleImages.map((image, index) => {
              const state = stateOf(image.id);
              const linked = vm.refItems.find((item) => image.key === `source:${item.id}`);
              const manual = vm.manualRefItems.find((item) => item.assetId === image.id);
              const src = linked?.src ?? manual?.asset?.url;
              const name =
                image.label ??
                manual?.asset?.fileName ??
                t("filing.referenceNum", { index: index + 1 });
              return (
                <div
                  key={`${image.key}:${image.id}`}
                  className="hover:bg-muted/50 flex min-h-14 items-center gap-2 rounded-xl px-2 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:py-2"
                >
                  <label className="flex min-w-0 flex-1 items-center gap-2 max-sm:col-span-2">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-foreground"
                      checked={selectedIds.includes(image.id)}
                      disabled={state !== "missing" || disabled}
                      onChange={(event) =>
                        setSelected((ids) =>
                          event.target.checked
                            ? [...new Set([...ids, image.id])]
                            : ids.filter((id) => id !== image.id),
                        )
                      }
                      aria-label={t("filing.selectImage", { name })}
                    />
                    <span className="bg-muted size-9 shrink-0 overflow-hidden rounded-md">
                      {src && <img src={src} alt="" className="size-full object-cover" />}
                    </span>
                    <span className="min-w-0 truncate text-sm" title={name}>
                      {name}
                    </span>
                  </label>
                  <span
                    role="status"
                    className={
                      state === "active"
                        ? "text-status-success text-xs"
                        : "text-muted-foreground text-xs"
                    }
                  >
                    {state === "active"
                      ? t("filing.loaded")
                      : t(stateLabel(state) ?? "filing.notConfirmed")}
                  </span>
                  {hasFilingRecord(state) && canvasFiling && (
                    <Button
                      size="xs"
                      className="max-sm:h-9"
                      variant="ghost"
                      onClick={() => {
                        setOpen(false);
                        canvasFiling.show(image.id);
                      }}
                    >
                      {t("filing.history")}
                    </Button>
                  )}
                </div>
              );
            })}
            {visibleImages.length === 0 && (
              <p className="text-muted-foreground px-2 py-6 text-center text-sm">
                {filing.checkFailed
                  ? t("filing.checkUnavailable")
                  : !check
                    ? t("filing.loadingCheck")
                    : !check.supported
                      ? t("filing.modelUnsupported")
                      : t("filing.nothingPending")}
              </p>
            )}
          </div>
          <DialogFooter className="flex-row justify-end bg-transparent *:rounded-full max-sm:*:h-11">
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("assetsUi.cancel")}
            </Button>
            <Button
              disabled={disabled || selectedIds.length === 0 || !canvasFiling || !check?.supported}
              onClick={() => {
                if (!canvasFiling || !check?.supported) return;
                const submitted = vm.filingImages.filter((image) => selectedIds.includes(image.id));
                setOpen(false);
                startVideoFiling(canvasFiling, vm, filing, submitted);
              }}
            >
              {t("filing.startFiling")}
              {selectedIds.length > 0
                ? " · " + t("filing.pickCount", { count: selectedIds.length })
                : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
