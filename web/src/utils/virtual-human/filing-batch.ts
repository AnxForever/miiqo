import i18n from "i18next";
import type { FilingBatchInput, FilingBatchItem } from "@/api/virtual-human/filing-batch";

export type FilingBatchFilter = "all" | "running" | "attention" | "finished";
type StatusItem = Pick<FilingBatchItem, "state" | "can_retry" | "can_refresh">;

const states = [
  "ready",
  "queued",
  "submitting",
  "sending",
  "retrying",
  "processing",
  "confirmation_pending",
  "active",
  "failed",
  "submission_failed",
  "processing_failed",
  "paused",
  "skipped",
  "removed",
] as const;
const reasons = [
  "duplicate_selected",
  "already_enrolled",
  "already_pending",
  "asset_missing",
  "image_only",
  "invalid_name",
  "image_limit",
  "human_limit",
  "invalid_image",
  "excluded",
] as const;

/** 未识别的服务端阶段和原因保留原值，便于核对旧记录。 */
export function filingItemLabel(state: string) {
  const key = states.find((value) => value === state);
  return key ? i18n.t(`editor:filing.${key}`) : state;
}
export function filingItemReason(reason: string) {
  const key = reasons.find((value) => value === reason);
  return key ? i18n.t(`editor:filing.${key}`) : reason;
}

/** 按图片聚合不同渠道，换图保留同一条原始图片历史。 */
export function filingImages(items: FilingBatchItem[]) {
  const groups = new Map<string, FilingBatchItem[]>();
  for (const item of items) {
    const group = groups.get(item.asset_id);
    if (group) group.push(item);
    else groups.set(item.asset_id, [item]);
  }
  return groups;
}

export function filingNeedsAttention(item: StatusItem) {
  return Boolean(
    item.can_refresh || ["failed", "skipped", "confirmation_pending"].includes(item.state),
  );
}

export function filingInProgress(item: StatusItem) {
  return !filingNeedsAttention(item) && !["active", "removed"].includes(item.state);
}

export function filingSubmissionItems(
  items: FilingBatchInput["items"],
  preview: readonly Pick<FilingBatchItem, "state" | "reason">[],
): FilingBatchInput["items"] {
  return items.map((item, index) => {
    const { state, reason } = preview[index] ?? {};
    return {
      ...item,
      skip: state !== "ready",
      ...(reason === "image_limit" || reason === "human_limit" ? { skip_reason: reason } : {}),
    };
  });
}

export function formatFilingDuration(milliseconds: number) {
  if (milliseconds < 1000) return i18n.t("editor:filing.ms", { count: milliseconds });
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return i18n.t("editor:filing.seconds", { count: seconds });
  return i18n.t("editor:filing.minutes", {
    minutes: Math.floor(seconds / 60),
    seconds: seconds % 60,
  });
}

export function filingBatchSummary(items: StatusItem[]) {
  const summary = {
    active: 0,
    running: 0,
    failed: 0,
    uncertain: 0,
    skipped: 0,
    removed: 0,
    retry: 0,
    refresh: 0,
    queued: 0,
    processingAwaitingRefresh: 0,
  };
  for (const item of items) {
    if (item.can_retry) summary.retry++;
    if (item.can_refresh) summary.refresh++;
    switch (item.state) {
      case "active":
        summary.active++;
        break;
      case "failed":
        summary.failed++;
        break;
      case "skipped":
        summary.skipped++;
        break;
      case "removed":
        summary.removed++;
        break;
      case "confirmation_pending":
        summary.uncertain++;
        break;
      default:
        summary.running++;
        if (item.state === "processing" && item.can_refresh) summary.processingAwaitingRefresh++;
        if (["queued", "retrying", "paused"].includes(item.state)) summary.queued++;
    }
  }
  return summary;
}

export function filingBatchMatches(items: StatusItem[], filter: FilingBatchFilter) {
  const summary = filingBatchSummary(items);
  const ongoing = summary.running + summary.uncertain > 0;
  switch (filter) {
    case "running":
      return ongoing;
    case "attention":
      return (
        summary.failed + summary.uncertain + summary.skipped + summary.processingAwaitingRefresh > 0
      );
    case "finished":
      return !ongoing;
    default:
      return true;
  }
}

export function defaultFilingName(fileName: string | null) {
  return Array.from((fileName ?? "").replace(/\.[^.]+$/, "").trim())
    .slice(0, 30)
    .join("");
}
