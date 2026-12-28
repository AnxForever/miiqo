import { useState } from "react";
import { useTranslation } from "react-i18next";
import i18n from "i18next";
import { Copy, ImageIcon, RefreshCw, UserRound } from "lucide-react";
import { toast } from "sonner";
import "./filing-motion.css";
import type { AssetDto } from "@/api/asset/type";
import type { FilingBatch, FilingBatchItem } from "@/api/virtual-human/filing-batch";
import { AssetCover } from "@/components/assets/asset-card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  filingImages,
  filingItemLabel,
  filingItemReason,
  filingInProgress,
  filingNeedsAttention,
  formatFilingDuration,
} from "@/utils/virtual-human/filing-batch";

/** 日期使用界面语言和浏览器时区。 */
export function filingTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(i18n.language, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function copyFilingText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(i18n.t("editor:filing.copied"));
  } catch {
    toast.error(i18n.t("editor:filing.copyFailed"));
  }
}

type ResultProps = {
  batch: FilingBatch;
  onHuman?: (id: string, replaceImageId?: string) => void;
  previewAssets?: ReadonlyMap<string, AssetDto>;
};

/** 同图合并展示，各渠道的状态、诊断和重试时间独立保留。 */
export function FilingResultRows({ batch, onHuman, previewAssets }: ResultProps) {
  const { t } = useTranslation("editor");
  const [only, setOnly] = useState<"all" | "attention" | "running">("all");
  const items =
    only === "all"
      ? batch.items
      : batch.items.filter(only === "attention" ? filingNeedsAttention : filingInProgress);
  const groups = filingImages(items);
  return (
    <>
      <div role="group" aria-label={t("filing.filterImages")} className="flex flex-wrap gap-1">
        {(["all", "attention", "running"] as const).map((id) => (
          <Button
            key={id}
            size="sm"
            variant={only === id ? "secondary" : "ghost"}
            aria-pressed={only === id}
            onClick={() => setOnly(id)}
            className="rounded-full px-3 text-xs max-sm:h-9 max-sm:px-2 motion-reduce:transition-none"
          >
            {t(
              id === "all"
                ? "filing.allImages"
                : id === "attention"
                  ? "filing.attention"
                  : "filing.inProgress",
            )}
          </Button>
        ))}
      </div>
      {groups.size === 0 && (
        <div
          role="status"
          className="text-muted-foreground grid justify-items-center gap-3 py-5 text-center text-sm"
        >
          {t(
            only === "attention" &&
              batch.items.length > 0 &&
              batch.items.every((item) => item.state === "active")
              ? "filing.finishedReview"
              : "filing.noImages",
          )}
          {only !== "all" && batch.items.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => setOnly("all")}
            >
              {t("filing.seeAll")}
            </Button>
          )}
        </div>
      )}
      <ul className="grid min-w-0 gap-3 text-sm">
        {[...groups].map(([assetId, rows]) => {
          const item = rows[0]!;
          const asset = previewAssets?.get(item.current_asset_id ?? assetId);
          const person = rows.find((row) => row.human_id && row.state !== "removed")?.human_id;
          const replace = rows.find(
            (row) =>
              row.human_id &&
              row.image_id &&
              row.state === "failed" &&
              row.can_replace &&
              !row.can_retry,
          );
          return (
            <li
              key={assetId}
              data-slot="filing-image"
              className="ring-chrome-border bg-chrome/40 min-w-0 space-y-2.5 rounded-2xl p-3 ring-1"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  data-scanning={
                    rows.some((row) => filingInProgress(row) && row.state !== "paused") || undefined
                  }
                  className="mq-filing-photo bg-chrome-hover text-muted-foreground relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl"
                  aria-hidden
                >
                  {asset ? <AssetCover asset={asset} /> : <ImageIcon className="size-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium wrap-anywhere">
                    {item.name || t("filing.image", { id: assetId })}
                  </p>
                  {item.current_asset_id && (
                    <span className="text-muted-foreground text-xs wrap-anywhere">
                      {t("filing.replaced", { id: assetId })}
                    </span>
                  )}
                </div>
                {person && onHuman && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="rounded-full max-sm:h-9"
                    onClick={() => onHuman(person)}
                  >
                    <UserRound aria-hidden />
                    {t("filing.viewPerson")}
                  </Button>
                )}
              </div>
              {rows.map((row, index) => (
                <FilingResultDetail key={row.channel ?? index} item={row} />
              ))}
              {onHuman && replace && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full max-sm:h-9"
                  onClick={() => onHuman(replace.human_id!, replace.image_id!)}
                >
                  <RefreshCw aria-hidden />
                  {t("filing.replace")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function FilingResultDetail({ item }: { item: FilingBatchItem }) {
  const { t } = useTranslation("editor");
  const diagnostic = item.diagnostic;
  const phase = item.state === "failed" ? item.phase || item.state : item.state;
  const manual = item.state === "processing" && item.can_refresh;
  const ongoing = filingInProgress(item) && item.state !== "paused";
  return (
    <div className="border-chrome-border text-muted-foreground grid min-w-0 gap-1.5 border-t pt-2 text-xs wrap-anywhere">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        {item.channel && <span className="min-w-0">{item.channel}</span>}
        <span className="text-foreground flex items-center gap-1.5 font-medium">
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full bg-muted-foreground/60",
              ongoing && "bg-status-running motion-safe:animate-pulse",
              item.state === "active" && "bg-emerald-500",
              filingNeedsAttention(item) && "bg-beam",
              item.state === "failed" && "bg-destructive",
            )}
          />
          {manual ? t("filing.manual") : filingItemLabel(phase)}
        </span>
      </div>
      {item.reason && <p>{filingItemReason(item.reason)}</p>}
      {diagnostic?.message && <p>{diagnostic.message}</p>}
      {item.next_at && (
        <p>
          {t(item.state === "retrying" ? "filing.nextRetry" : "filing.nextCheck")}{" "}
          {filingTime(item.next_at)}
        </p>
      )}
      {item.updated_at && (
        <p className="tabular-nums">
          {t("filing.updated", { time: filingTime(item.updated_at) })}
          {item.elapsed_ms !== undefined &&
            " · " + t("filing.elapsed", { duration: formatFilingDuration(item.elapsed_ms) })}
        </p>
      )}
      {!!(
        item.events?.length ||
        diagnostic?.reference_id ||
        diagnostic?.code ||
        diagnostic?.request_id
      ) && (
        <details>
          <summary className="hover:text-foreground cursor-pointer py-1">
            {t("filing.diagnosis")}
          </summary>
          {diagnostic?.reference_id && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void copyFilingText(diagnostic.reference_id!)}
            >
              <Copy aria-hidden />
              {t("filing.copyRef")}
            </Button>
          )}
          {(diagnostic?.code || diagnostic?.request_id) && (
            <p>{[diagnostic.code, diagnostic.request_id].filter(Boolean).join(" · ")}</p>
          )}
          <ol className="border-chrome-border mt-1 grid gap-2 border-l pl-3">
            {item.events?.map((event, index) => {
              const fields = [
                filingTime(event.created_at),
                event.action || filingItemLabel(event.phase),
                event.duration_ms !== undefined && formatFilingDuration(event.duration_ms),
                event.http_status && "HTTP " + event.http_status,
                event.attempt > 0 && t("filing.attempt", { count: event.attempt }),
                event.code,
                event.request_id,
                event.message,
                event.next_at &&
                  event.phase !== "sending" &&
                  t("filing.nextEvent") + " " + filingTime(event.next_at),
              ];
              return (
                <li key={event.created_at + "-" + index}>{fields.filter(Boolean).join(" · ")}</li>
              );
            })}
          </ol>
        </details>
      )}
    </div>
  );
}
