import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Cloud, Crosshair, PencilLine, Sparkles } from "lucide-react";
import i18n from "i18next";

import { CopyButton } from "@/components/admin-ui/copy-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { canonicalStructuredValue } from "@/utils/canvas/collaboration-graph";
import type { CanvasComparison } from "@/utils/canvas/conflict-comparison";

const fieldNames = new Map<string, string>([
  ["position", "position"],
  ["parentId", "parent"],
  ["width", "width"],
  ["height", "height"],
  ["data.label", "label"],
  ["data.text", "text"],
  ["data.prompt", "prompt"],
  ["data.color", "color"],
  ["data.labelColor", "labelColor"],
  ["data.model", "model"],
  ["data.params", "params"],
  ["data.character", "character"],
  ["data.scene", "scene"],
  ["data.timeline", "timeline"],
  ["data.storyboard", "storyboard"],
  ["data.assetId", "asset"],
  ["data.activeOutputId", "output"],
  ["data.manualReferences", "references"],
  ["data.filedImageRefs", "references"],
]);

/** 协作操作使用字段路径，向创作者展示对应的编辑项。 */
export function conflictFieldName(field: string) {
  const key = fieldNames.get(field);
  return i18n.t(key ? `collab:conflicts.${key}` : "collab:conflicts.other");
}

function displayValue(value: unknown, field: string) {
  if (value === null || value === undefined) return i18n.t("collab:conflicts.none");
  if (typeof value === "string") return value.trim() ? value : i18n.t("collab:conflicts.empty");
  if (field === "position" && typeof value === "object" && "x" in value && "y" in value) {
    return `X ${value.x}   Y ${value.y}`;
  }
  return JSON.stringify(canonicalStructuredValue(value), null, 2);
}

/** 找到共同的开头和结尾。只为相近的文字标出改动，避免整段上色。 */
function changedText(latest: string, mine: string) {
  if (
    latest === mine ||
    !latest ||
    !mine ||
    Math.max(latest.length, mine.length) > 12000 ||
    typeof Intl.Segmenter !== "function"
  )
    return;
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const split = (text: string) => Array.from(segmenter.segment(text), (part) => part.segment);
  const left = split(latest);
  const right = split(mine);
  const min = Math.min(left.length, right.length);
  let start = 0;
  while (start < min && left[start] === right[start]) start++;
  let end = 0;
  while (end < min - start && left[left.length - 1 - end] === right[right.length - 1 - end]) end++;
  if ((start + end) * 3 < Math.max(left.length, right.length)) return;

  const mark = (units: string[], local: boolean) => {
    const stop = units.length - end;
    return (
      <>
        {units.slice(0, start).join("")}
        {start < stop && (
          <mark
            className={cn(
              "rounded-sm text-inherit motion-safe:animate-in motion-safe:fade-in",
              local ? "bg-status-running/20" : "bg-status-warning/20",
            )}
          >
            {units.slice(start, stop).join("")}
          </mark>
        )}
        {units.slice(stop).join("")}
      </>
    );
  };
  return { latest: mark(left, false), mine: mark(right, true) };
}

/** 云端已保存的内容和本人草稿始终左右对应，窄屏下按相同顺序上下排列。 */
export function VersionPair({
  latest,
  mine,
  copyText,
  suggestion = false,
}: {
  latest: ReactNode;
  mine: ReactNode;
  copyText?: string;
  suggestion?: boolean;
}) {
  const { t } = useTranslation(["collab", "common"]);
  const headings = suggestion
    ? [t("suggestions.current"), t("common:brand.coLabel")]
    : [t("conflicts.latest"), t("conflicts.mine")];
  const [copyError, setCopyError] = useState(false);
  return (
    <div className="grid min-w-0 gap-2 sm:grid-cols-2">
      {[false, true].map((local) => {
        const Icon = local ? (suggestion ? Sparkles : PencilLine) : Cloud;
        return (
          <div
            key={String(local)}
            data-version={local ? "draft" : "latest"}
            className={cn(
              "min-w-0 rounded-xl px-3 pt-2 pb-3 ring-1 ring-inset",
              local
                ? "bg-status-running/6 ring-status-running/20"
                : "bg-background/65 ring-chrome-border",
            )}
          >
            <div
              className={cn(
                "mb-1 flex min-h-6 items-center gap-1.5 text-xs font-medium",
                local ? "text-status-running" : "text-muted-foreground",
              )}
            >
              <Icon aria-hidden className="size-3.5 shrink-0" />
              {headings[local ? 1 : 0]}
              {local && copyText && (
                <CopyButton
                  text={copyText}
                  label={t(suggestion ? "suggestions.copy" : "conflicts.copy")}
                  iconOnly
                  className="ml-auto size-7 rounded-full"
                  onError={() => setCopyError(true)}
                  onCopied={() => setCopyError(false)}
                />
              )}
            </div>
            <div
              className="max-h-48 overflow-auto overscroll-contain text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap tabular-nums select-text"
              dir="auto"
            >
              {local ? mine : latest}
            </div>
            {local && copyError && (
              <p className="text-destructive mt-1 text-xs" role="alert">
                {t("conflicts.copyFailed")}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ConflictComparison({
  row,
  label,
  onLocate,
  locatingDisabled,
  suggestion,
}: {
  row: CanvasComparison;
  label?: string;
  onLocate?: () => boolean;
  locatingDisabled?: boolean;
  suggestion?: boolean;
}) {
  const { t } = useTranslation("collab");
  const [failed, setFailed] = useState(false);
  const field = row.action
    ? t(row.action === "delete" ? "conflicts.clear" : "conflicts.create")
    : conflictFieldName(row.field);
  const name = label?.trim() || t(`conflicts.${row.kind}`) + " " + row.id;
  const mine = displayValue(row.mine, row.field);
  const diff = useMemo(() => {
    if (
      row.missing ||
      row.action ||
      typeof row.mine !== "string" ||
      typeof row.latest !== "string" ||
      !row.mine.trim() ||
      !row.latest.trim()
    )
      return;
    return changedText(row.latest, row.mine);
  }, [row.mine, row.latest, row.action, row.missing]);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 items-center gap-2 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-y-1">
        <h3 title={name} className="min-w-0 text-sm font-semibold wrap-anywhere max-sm:col-span-2">
          {name}
        </h3>
        <span className="text-muted-foreground shrink-0 text-xs wrap-anywhere">{field}</span>
        {onLocate && (
          <Button
            variant="ghost"
            size="sm"
            disabled={locatingDisabled}
            className="ml-auto h-8 rounded-full px-2 text-xs"
            onClick={() => setFailed(!onLocate())}
          >
            <Crosshair aria-hidden className="size-3.5" />
            {t("conflicts.locateNode")}
          </Button>
        )}
      </div>
      {failed && (
        <p className="text-destructive text-xs" role="alert">
          {t("comments.noNode")}
        </p>
      )}
      {row.origin !== undefined && (
        <div className="text-muted-foreground grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-2 text-xs leading-relaxed">
          <span>{t("conflicts.origin")}</span>
          <div
            dir="auto"
            className="max-h-24 overflow-auto wrap-anywhere whitespace-pre-wrap tabular-nums select-text"
          >
            {displayValue(row.origin, row.field)}
          </div>
        </div>
      )}
      <VersionPair
        key={JSON.stringify([
          row.kind,
          row.id,
          row.field,
          typeof row.mine === "string" ? row.mine : null,
        ])}
        suggestion={suggestion}
        latest={
          row.missing
            ? t("conflicts.deleted")
            : (diff?.latest ?? displayValue(row.latest, row.field))
        }
        mine={row.action === "delete" ? t("conflicts.deleted") : (diff?.mine ?? mine)}
        copyText={typeof row.mine === "string" ? row.mine : undefined}
      />
    </div>
  );
}
