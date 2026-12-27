import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CloudDownload, CopyPlus, LoaderCircle, TriangleAlert } from "lucide-react";

import type { CanvasGraphDto, CanvasDetailDto } from "@/api/canvas/type";
import think from "@/assets/auth/think.webp";
import fail from "@/assets/auth/fail.webp";
import { DialogSession } from "@/components/dialog-session";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { diffCollaborationGraph } from "@/utils/canvas/collaboration-graph";
import { compareCanvasEdits } from "@/utils/canvas/conflict-comparison";

import { ConflictComparison, VersionPair } from "./conflict-comparison";

type ConflictProps = {
  latest: CanvasDetailDto;
  getDraft: () => CanvasGraphDto | null;
  onLoadLatest: () => void;
  onSaveAsCopy: (draft: CanvasGraphDto) => Promise<void>;
};

/** 打开时只计算一次对照。另存始终使用完整图谱，包括协作字段以外的画布内容。 */
function DraftReview({ latest, draft }: { latest: CanvasDetailDto; draft: CanvasGraphDto }) {
  const { t } = useTranslation("editor");
  const { rows, labels } = useMemo(() => {
    const nodes = new Map(latest.graph.nodes.map((node) => [node.id, node]));
    const labels = new Map(draft.nodes.map((node) => [node.id, node.data.label]));
    const edges = new Map(latest.graph.edges.map((edge) => [edge.id, edge]));
    const changes = diffCollaborationGraph(latest.graph, draft);
    const rows = compareCanvasEdits(nodes, edges, [{ changes }]);
    for (const [id, node] of nodes) labels.set(id, node.data.label);
    return { rows, labels };
  }, [latest.graph, draft]);
  const [more, setMore] = useState(false);
  const totals = (graph: CanvasGraphDto) =>
    t("recovery.totals", { nodes: graph.nodes.length, edges: graph.edges.length });
  const shown = more ? rows : rows.slice(0, 3);
  return (
    <div className="grid min-h-0 gap-4 overflow-y-auto overscroll-contain px-5 py-4">
      {rows.length === 0 && <VersionPair latest={totals(latest.graph)} mine={totals(draft)} />}
      {shown.map((row) => (
        <ConflictComparison
          key={JSON.stringify([row.kind, row.id, row.field])}
          row={row}
          label={labels.get(row.id)}
        />
      ))}
      {shown.length < rows.length && (
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-center rounded-full"
          onClick={() => setMore(true)}
        >
          {t("recovery.more", { count: rows.length - shown.length })}
        </Button>
      )}
    </div>
  );
}

/** 只有另存成功或明确放弃才结束冲突。切换画布时卸载的旧会话不能清理下一次打开的草稿。 */
function RecoverySession({ latest, getDraft, onLoadLatest, onSaveAsCopy }: ConflictProps) {
  const { t } = useTranslation("editor");
  const [draft, setDraft] = useState(getDraft);
  const [discarding, setDiscarding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const safeAction = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    safeAction.current?.focus({ preventScroll: true });
  }, [discarding, failed]);

  const save = async () => {
    if (busy.current) return;
    const current = getDraft();
    setDraft(current);
    if (!current) return;
    busy.current = true;
    setSaving(true);
    setFailed(false);
    try {
      await onSaveAsCopy(current);
    } catch {
      busy.current = false;
      if (mounted.current) {
        setSaving(false);
        setFailed(true);
      }
      return;
    }
    if (mounted.current) onLoadLatest();
  };
  const chooseLatest = () => {
    if (busy.current) return;
    if (!discarding) {
      setDiscarding(true);
      return;
    }
    busy.current = true;
    onLoadLatest();
  };
  return (
    <>
      <div className="border-chrome-border from-status-running/10 relative grid shrink-0 gap-1 border-b bg-linear-to-r to-transparent py-4 pr-5 pl-20">
        <img
          key={String(failed || discarding)}
          src={failed || discarding ? fail : think}
          alt=""
          draggable={false}
          className="absolute top-1/2 left-4 size-13 -translate-y-1/2 object-contain motion-safe:animate-in motion-safe:zoom-in-90"
        />
        <AlertDialogTitle className="text-lg font-semibold tracking-tight">
          {t(discarding ? "recovery.discardTitle" : "recovery.title")}
        </AlertDialogTitle>
        <p className="truncate text-xs text-muted-foreground" title={latest.title}>
          {latest.title}
        </p>
      </div>
      <AlertDialogDescription
        className="shrink-0 px-5 pt-4 text-sm leading-relaxed data-[confirm=true]:pb-4"
        data-confirm={discarding}
      >
        {t(discarding ? "recovery.discardBody" : "recovery.description")}
      </AlertDialogDescription>
      {!discarding && draft && <DraftReview latest={latest} draft={draft} />}
      {!discarding && (failed || !draft) && (
        <p role="alert" className="text-destructive mx-5 flex items-center gap-2 py-3 text-sm">
          <TriangleAlert className="size-4 shrink-0" />
          {t(draft ? "recovery.failed" : "recovery.notReady")}
        </p>
      )}
      <div className="border-chrome-border flex shrink-0 flex-wrap justify-end gap-2 border-t p-4 max-sm:grid max-sm:grid-cols-1">
        <Button
          ref={safeAction}
          type="button"
          className="h-10 rounded-full sm:order-last"
          disabled={saving}
          onClick={() => {
            if (discarding) setDiscarding(false);
            else void save();
          }}
        >
          {discarding ? (
            <ArrowLeft />
          ) : saving ? (
            <LoaderCircle className="motion-safe:animate-spin" />
          ) : (
            <CopyPlus />
          )}
          {t(
            discarding
              ? "recovery.back"
              : saving
                ? "recovery.saving"
                : failed
                  ? "recovery.retry"
                  : "recovery.save",
          )}
        </Button>
        <Button
          className="h-10 rounded-full"
          type="button"
          variant={discarding ? "destructive" : "outline"}
          disabled={saving}
          onClick={chooseLatest}
        >
          {!discarding && <CloudDownload />}
          {t(discarding ? "recovery.discard" : "recovery.latest")}
        </Button>
      </div>
    </>
  );
}

/** 409 保存冲突与打开旧草稿共用入口，背景和 Esc 都不能跳过用户的决定。 */
export function ConflictDialog({ open, ...props }: ConflictProps & { open: boolean }) {
  return (
    <AlertDialog open={open}>
      <AlertDialogContent className="bg-chrome ring-chrome-border flex max-h-[92dvh] min-w-0 flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-2xl backdrop-blur-2xl data-[size=default]:max-w-[calc(100%-2rem)] motion-reduce:animate-none data-[size=default]:sm:max-w-xl">
        <DialogSession open={open}>
          <RecoverySession {...props} />
        </DialogSession>
      </AlertDialogContent>
    </AlertDialog>
  );
}
