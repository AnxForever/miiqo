import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Check, Cloud, RefreshCcw } from "lucide-react";

import { ConflictComparison } from "@/components/canvas-editor/conflict-comparison";
import type { CanvasConflictAdapter } from "@/components/canvas-workbench/canvas-session";
import { Button } from "@/components/ui/button";
import type { CanvasComparison } from "@/utils/canvas/conflict-comparison";
import type { ConflictReview } from "@/utils/canvas/collaboration-session";

/** 兼容只带冲突回执的会话。新会话同时提供同批其他字段和后续输入。 */
function reviewRows(edit: ConflictReview): CanvasComparison[] {
  if (edit.comparisons?.length) return edit.comparisons;
  return (edit.conflict ?? []).map(({ id, kind, field, value }) => {
    const change = edit.batch.changes.find((item) => item.id === id && item.kind === kind);
    const values = edit.draftValues?.[id];
    return {
      id,
      kind: change?.kind ?? (kind === "edge" || kind === "group" ? kind : "node"),
      field,
      origin: edit.origins?.[id]?.[field],
      latest: value,
      mine: values && Object.hasOwn(values, field) ? values[field] : change?.fields?.[field],
      action: change?.action,
    };
  });
}

export function CollaborationConflict({
  edit,
  active,
  resolve,
  labels,
  hasNode,
  locate,
}: {
  edit: ConflictReview;
  active: boolean;
  resolve: CanvasConflictAdapter["resolve"];
  labels?: ReadonlyMap<string, string>;
  hasNode: (id: string) => boolean;
  locate: (id: string) => boolean;
}) {
  const { t } = useTranslation("collab");
  const { batch, reviewRevision, expired, rejected } = edit;
  const rows = reviewRows(edit);
  // 只有面前的值变化了才要求重新核对，其他人移动不相关节点时仍能照常处理。
  const signature = JSON.stringify(rows);
  const [seen, setSeen] = useState(signature);
  const changed = seen !== signature;
  const missing = rows.some((row) => row.missing);
  const handling = useRef(false);
  const choose = async (mine: boolean) => {
    if (!active || handling.current || changed || (mine && missing)) return;
    handling.current = true;
    try {
      if (mine) await resolve(batch.opId, true, reviewRevision);
      else await resolve(batch.opId, false);
    } finally {
      handling.current = false;
    }
  };
  return (
    <section className="bg-chrome-hover ring-chrome-border grid min-w-0 gap-3 rounded-2xl p-3 ring-1 sm:p-4">
      {(rejected || expired) && (
        <p className="flex gap-2 text-xs leading-relaxed">
          <AlertTriangle className="text-status-warning mt-0.5 size-4 shrink-0" aria-hidden />
          {t(rejected ? "conflicts.rejected" : "conflicts.expired", {
            count: batch.changes.length,
          })}
        </p>
      )}
      {rows.length > 1 && (
        <p className="text-muted-foreground text-xs">{t("conflicts.description")}</p>
      )}
      {rows.map((row) => (
        <ConflictComparison
          key={JSON.stringify([row.kind, row.id, row.field])}
          row={row}
          label={row.kind === "edge" ? undefined : labels?.get(row.id)}
          onLocate={
            active && row.kind !== "edge" && !row.missing && hasNode(row.id)
              ? () => locate(row.id)
              : undefined
          }
        />
      ))}
      {missing && (
        <p className="text-xs leading-relaxed" role="status">
          {t("conflicts.missing")}
        </p>
      )}
      {changed && (
        <div
          className="border-status-warning/40 bg-status-warning/10 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2 text-xs"
          role="status"
        >
          {t("conflicts.newer")}
          <Button variant="outline" size="sm" disabled={!active} onClick={() => setSeen(signature)}>
            <RefreshCcw />
            {t("conflicts.confirmUpdate")}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2 max-sm:grid max-sm:grid-cols-1">
        <Button
          className="min-h-9 rounded-full"
          variant="outline"
          disabled={!active || changed}
          onClick={() => void choose(false)}
        >
          <Cloud />
          {t("conflicts.keepLatest")}
        </Button>
        <Button
          className="min-h-9 rounded-full"
          disabled={!active || changed || missing}
          onClick={() => void choose(true)}
        >
          <Check />
          {t("conflicts.applyMine")}
        </Button>
      </div>
    </section>
  );
}
