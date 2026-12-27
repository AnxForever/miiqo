import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  ChevronRight,
  Copy,
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  X,
} from "lucide-react";
import type { AssetDto } from "@/api/asset/type";
import type { FilingBatch } from "@/api/virtual-human/filing-batch";
import look from "@/assets/auth/look.webp";
import monitor from "@/assets/auth/monitor.webp";
import jump from "@/assets/auth/jump.webp";
import { Logo } from "@/components/brand/logo";
import { EmptyMark } from "@/components/home/empty-mark";
import { Segmented } from "@/components/home/segmented";
import { DialogSession } from "@/components/dialog-session";
import { AssetCover } from "@/components/assets/asset-card";
import { Button } from "@/components/ui/button";
import { HumanDetailDialog } from "@/components/virtual-human/human-detail-dialog";
import { filingPreviews } from "@/utils/virtual-human/virtual-human";
import { useFilingRecords } from "@/hooks/use-filing-records";
import type { useVirtualHumans } from "@/hooks/use-virtual-humans";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  filingBatchSummary,
  filingImages,
  type FilingBatchFilter,
} from "@/utils/virtual-human/filing-batch";
import { copyFilingText, filingTime, FilingResultRows } from "./filing-results";
export { FilingResultRows };

type FilingRecordsProps = {
  open: boolean;
  seed?: FilingBatch | null;
  onClose: () => void;
  onHuman?: (id: string, replaceImageId?: string) => void;
  humans?: ReturnType<typeof useVirtualHumans>;
  /** 按素材 ID 查找批次图片的缩略图。 */
  previewAssets?: ReadonlyMap<string, AssetDto>;
  onImageReplaced?: (previous: AssetDto, next: AssetDto) => void;
};

const filters = ["all", "running", "attention", "finished"] as const;
const errors = {
  list: "filing.loadError",
  more: "filing.moreError",
  detail: "filing.detailError",
  sync: "filing.syncError",
  action: "filing.operationError",
  export: "filing.exportError",
} as const;
const barColors = {
  activeCount: "bg-emerald-500",
  failedCount: "bg-destructive",
  uncertainCount: "bg-beam",
  checkCount: "bg-beam",
  pausedCount: "bg-muted-foreground/60",
  runningCount: "bg-status-running motion-safe:animate-pulse",
  skippedCount: "bg-muted-foreground/50",
  removedCount: "bg-muted-foreground/40",
};

export function FilingRecords({
  open,
  onClose,
  onHuman,
  humans,
  seed,
  previewAssets,
  onImageReplaced,
}: FilingRecordsProps) {
  const [destination, setDestination] = useState<{ id: string; imageId?: string } | null>(null);
  const list = humans?.humans ?? [];
  const previews = useMemo(
    () => previewAssets ?? filingPreviews(humans?.humans ?? []),
    [previewAssets, humans?.humans],
  );
  const openHuman = humans
    ? (id: string, imageId?: string) => {
        setDestination({ id, imageId });
        humans.reload();
        onClose();
      }
    : onHuman;
  return (
    <>
      <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
        <SheetContent
          showCloseButton={false}
          className="bg-chrome border-chrome-border gap-3 backdrop-blur-2xl data-[side=right]:w-full data-[side=right]:sm:max-w-[33rem] motion-reduce:transition-none"
        >
          <DialogSession open={open}>
            <FilingRecordsBody
              seed={seed}
              onHuman={openHuman}
              open={open}
              previewAssets={previews}
            />
          </DialogSession>
        </SheetContent>
      </Sheet>
      {humans && (
        <HumanDetailDialog
          human={list.find((human) => human.id === destination?.id) ?? null}
          humans={list}
          filingReady={humans.filingReady}
          channels={humans.filingChannels}
          replaceImageId={destination?.imageId}
          onClose={() => setDestination(null)}
          onChange={humans.upsert}
          onImageReplaced={
            onImageReplaced &&
            ((previous, next) => {
              setDestination(null);
              onImageReplaced(previous, next);
            })
          }
          onRemoved={(id) => {
            setDestination(null);
            humans.drop(id);
          }}
        />
      )}
    </>
  );
}

export function FilingRecordsBody({
  open,
  seed,
  onHuman,
  previewAssets,
  assetIds,
  embedded,
}: Omit<FilingRecordsProps, "onClose"> & { assetIds?: ReadonlySet<string>; embedded?: boolean }) {
  const { t } = useTranslation("editor");
  const records = useFilingRecords(open, seed);
  const { batch, page, filter, pending, failure } = records;
  const busy = pending !== null;
  const listing = useRef<HTMLDivElement>(null);
  const [previous, setPrevious] = useState<string | null>(null);
  const scroll = useRef(0);
  const alert = failure && t(errors[failure.kind]);
  const visible = page?.items.filter(
    (row) =>
      !assetIds ||
      row.items.some(
        (item) =>
          assetIds.has(item.asset_id) ||
          (item.current_asset_id && assetIds.has(item.current_asset_id)),
      ),
  );
  const backButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const batchId = batch?.id;
  useLayoutEffect(() => {
    if (!open) return;
    if (batchId) {
      if (previous) backButton.current?.focus({ preventScroll: true });
      return;
    }
    if (!returning.current || !previous || !listing.current || !page) return;
    returning.current = false;
    listing.current.scrollTop = scroll.current;
    const buttons = Array.from(
      listing.current.querySelectorAll<HTMLButtonElement>("[data-batch-id]"),
    );
    const original = buttons.find((button) => button.dataset.batchId === previous);
    const target =
      original ??
      buttons[0] ??
      listing.current.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]');
    target?.focus({ preventScroll: true });
  }, [open, batchId, previous, page]);

  return (
    <>
      {!embedded && (
        <SheetHeader className="flex-row items-center gap-3 border-b border-chrome-border">
          {!batch && <Logo size={40} src={look} />}
          <div className="min-w-0 flex-1">
            <SheetTitle>{t("filing.title")}</SheetTitle>
            <SheetDescription className="text-xs">
              {batch
                ? t("filing.submitted", { time: filingTime(batch.created_at) })
                : t("filing.historyHint")}
            </SheetDescription>
          </div>
          <SheetClose
            data-slot="sheet-close"
            aria-label={t("assetsUi.close")}
            render={<Button size="icon" variant="ghost" className="rounded-full" />}
          >
            <X aria-hidden />
          </SheetClose>
        </SheetHeader>
      )}
      <div
        ref={listing}
        key={batch?.id ?? "list"}
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-5 [scrollbar-width:thin] [&>*]:shrink-0"
      >
        {alert && failure.kind !== "more" && (
          <div
            className="bg-chrome-hover flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm"
            role="alert"
          >
            <span className="min-w-0 flex-1">{alert}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                failure.kind === "export" && batch
                  ? void records.download((text) =>
                      downloadFailures(t("filing.exportName"), batch.id, text),
                    )
                  : void records.sync()
              }
            >
              {t("filing.again")}
            </Button>
          </div>
        )}
        {batch ? (
          <>
            <div className="flex flex-wrap items-center gap-1">
              <Button
                ref={backButton}
                size="sm"
                variant="ghost"
                className="mr-auto rounded-full"
                disabled={busy}
                onClick={() => {
                  returning.current = true;
                  records.back();
                }}
              >
                <ArrowLeft aria-hidden />
                {t("filing.back")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="rounded-full"
                onClick={() => void copyFilingText(batch.id)}
              >
                <Copy aria-hidden />
                {t("filing.copy")}
              </Button>
            </div>
            <BatchOverview batch={batch} records={records} />
            <FilingResultRows
              key={batch.id}
              batch={batch}
              onHuman={onHuman}
              previewAssets={previewAssets}
            />
          </>
        ) : (
          <>
            <Segmented<FilingBatchFilter>
              variant="track"
              size="md"
              label={t("filing.byStatus")}
              value={filter}
              onChange={records.select}
              className="w-full [&_[role=tab]]:min-w-0 [&_[role=tab]]:flex-1 [&_[role=tab]]:px-1 [&_[role=tab]]:text-xs"
              options={filters.map((key) => ({
                value: key,
                label: t(key === "attention" ? "filing.shortAttention" : `filing.${key}`),
                ariaLabel: t(`filing.${key}`),
              }))}
            />
            {!page && !failure && (
              <div
                className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-3"
                role="status"
              >
                <Logo src={monitor} size={78} animated className="motion-reduce:animate-none" />
                {t("filing.loading")}
              </div>
            )}
            {visible?.length === 0 && !page?.before && !failure && (
              <EmptyMark
                className="flex-1"
                title={t(filter === "all" ? "filing.noRecords" : "filing.empty")}
                hint={
                  filter !== "all" && (
                    <Button
                      variant="outline"
                      className="rounded-full"
                      onClick={() => records.select("all")}
                    >
                      {t("filing.clear")}
                    </Button>
                  )
                }
              />
            )}
            <ul className="grid gap-2">
              {visible?.map((row) => (
                <li key={row.id} className="min-w-0">
                  <button
                    type="button"
                    data-batch-id={row.id}
                    aria-busy={pending === "detail" && previous === row.id}
                    disabled={busy}
                    onClick={() => {
                      returning.current = false;
                      setPrevious(row.id);
                      scroll.current = listing.current?.scrollTop ?? 0;
                      void records.openBatch(row.id);
                    }}
                    className="hover:bg-chrome-hover focus-visible:ring-ring/60 ring-chrome-border group flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none"
                  >
                    <BatchCover batch={row} previewAssets={previewAssets} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{filingTime(row.created_at)}</p>
                      {row.items.length > filingImages(row.items).size && (
                        <p className="text-muted-foreground mt-1 text-xs">
                          {t("filing.images", { count: filingImages(row.items).size })} ·{" "}
                          {t("filing.entries", { count: row.items.length })}
                        </p>
                      )}
                      <BatchSummary batch={row} />
                    </div>
                    <ChevronRight
                      aria-hidden
                      className="text-muted-foreground size-4 shrink-0 group-aria-busy:hidden"
                    />
                    <Loader2
                      aria-hidden
                      className="hidden size-4 shrink-0 motion-safe:animate-spin group-aria-busy:block"
                    />
                  </button>
                </li>
              ))}
            </ul>
            {failure?.kind === "more" && (
              <div
                role="alert"
                className="bg-chrome-hover flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm"
              >
                {alert}
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-full"
                  disabled={busy}
                  onClick={() => void records.sync()}
                >
                  {t("filing.again")}
                </Button>
              </div>
            )}
            {!!page?.before && failure?.kind !== "more" && (
              <Button
                variant="outline"
                className="rounded-full"
                disabled={busy}
                onClick={() => void records.loadMore()}
              >
                {pending === "more" && <Spinner />}
                {t("filing.next")}
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Spinner() {
  return <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />;
}

function BatchCover({
  batch,
  previewAssets,
}: Pick<FilingRecordsProps, "previewAssets"> & { batch: FilingBatch }) {
  const cover = batch.items
    .map((item) => previewAssets?.get(item.current_asset_id ?? item.asset_id))
    .find(Boolean);
  return (
    <span
      aria-hidden
      className="bg-chrome-hover relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl"
    >
      {cover ? (
        <AssetCover asset={cover} />
      ) : (
        <Logo
          src={batch.items.every((item) => item.state === "active") ? jump : monitor}
          size={42}
        />
      )}
    </span>
  );
}

function BatchSummary({ batch }: { batch: FilingBatch }) {
  const { t } = useTranslation("editor");
  const summary = filingBatchSummary(batch.items);
  const paused = batch.items.filter((item) => item.state === "paused").length;
  const counts = [
    [summary.active, "activeCount"],
    [summary.failed, "failedCount"],
    [summary.uncertain, "uncertainCount"],
    [summary.processingAwaitingRefresh, "checkCount"],
    [paused, "pausedCount"],
    [summary.running - paused - summary.processingAwaitingRefresh, "runningCount"],
    [summary.skipped, "skippedCount"],
    [summary.removed, "removedCount"],
  ] as const;
  return (
    <div className="mt-1 space-y-1.5">
      <p className="text-muted-foreground text-xs leading-relaxed tabular-nums">
        {counts
          .filter(([count]) => count > 0)
          .map(([count, key]) => t(`filing.${key}`, { count }))
          .join(" · ")}
      </p>
      <div aria-hidden className="bg-muted flex h-1 gap-px overflow-hidden rounded-full">
        {counts.map(
          ([count, key]) =>
            count > 0 && <span key={key} style={{ flex: count }} className={barColors[key]} />,
        )}
      </div>
    </div>
  );
}

function BatchOverview({
  batch,
  records,
}: {
  batch: FilingBatch;
  records: ReturnType<typeof useFilingRecords>;
}) {
  const { t } = useTranslation("editor");
  const { pending, action } = records;
  const busy = pending !== null;
  const summary = filingBatchSummary(batch.items);
  const issues =
    summary.failed + summary.uncertain + summary.processingAwaitingRefresh + summary.skipped;
  const pause = batch.paused ? "resume" : "pause";
  const total = filingImages(batch.items).size;
  const waiting = summary.running > summary.processingAwaitingRefresh && !batch.paused;
  const resolved = summary.active === batch.items.length && summary.active > 0;
  return (
    <div className="bg-chrome-hover space-y-3 rounded-2xl p-3">
      <div className="flex items-center gap-3">
        <Logo
          size={52}
          key={resolved ? "done" : waiting ? "waiting" : "idle"}
          src={resolved ? jump : waiting ? monitor : look}
          animated={busy}
          className={
            resolved && !busy
              ? "motion-safe:animate-in motion-safe:zoom-in-90 motion-safe:duration-200"
              : "motion-reduce:animate-none"
          }
        />
        <div className="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
          <p className="text-sm font-medium">
            {t("filing.images", { count: total })} ·{" "}
            {t("filing.entries", { count: batch.items.length })}
          </p>
          <BatchSummary batch={batch} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2 [&_button]:rounded-full max-sm:[&_button]:h-9">
        {summary.retry > 0 && (
          <Button size="sm" disabled={busy} onClick={() => void action("retry")}>
            {pending === "retry" ? <Spinner /> : <RotateCw aria-hidden />}
            {t("filing.retry", { count: summary.retry })}
          </Button>
        )}
        {summary.refresh > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void action("refresh")}
          >
            {pending === "refresh" && <Spinner />}
            {t("filing.refresh", { count: summary.refresh })}
          </Button>
        )}
        {(batch.paused || summary.queued > 0) && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void action(pause)}>
            {pending === pause ? (
              <Spinner />
            ) : batch.paused ? (
              <Play aria-hidden />
            ) : (
              <Pause aria-hidden />
            )}
            {t(batch.paused ? "filing.resume" : "filing.pause")}
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void records.sync()}>
          {pending === "sync" ? <Spinner /> : <RefreshCw aria-hidden />}
          {t("filing.progress")}
        </Button>
        {issues > 0 && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void records.download((text) =>
                downloadFailures(t("filing.exportName"), batch.id, text),
              )
            }
          >
            {pending === "export" ? <Spinner /> : <Download aria-hidden />}
            {t("filing.export")}
          </Button>
        )}
      </div>
    </div>
  );
}

function downloadFailures(prefix: string, id: string, text: string) {
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", text], { type: "text/tab-separated-values;charset=utf-8" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${prefix}-${id}.tsv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
