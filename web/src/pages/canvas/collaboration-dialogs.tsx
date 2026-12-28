import thinking from "@/assets/auth/think.webp";
import { CollaborationConflict } from "./collaboration-conflicts";
import { conflictFieldName } from "@/components/canvas-editor/conflict-comparison";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogSession } from "@/components/dialog-session";
import {
  hasCanvasCapability,
  type CanvasSession,
} from "@/components/canvas-workbench/canvas-session";

import { CanvasModeDialog } from "./chrome/canvas-mode-dialog";
import { CanvasCommentThread } from "./collaboration-comments";
import monitor from "@/assets/auth/monitor.webp";
import board from "@/assets/auth/board.webp";
import type { MentionTarget } from "./collaboration-mentions";
import { CanvasVersionHistory } from "./collaboration-history";

/** 协作会话注册到工作台的弹窗内容。 */
export function CollaborationDialogs({
  session,
  modeOpen,
  setModeOpen,
  historyOpen,
  setHistoryOpen,
  commentNode,
  setCommentNode,
  commentLabel,
  commentMention,
  historyLabels,
  conflictsOpen,
  setConflictsOpen,
}: {
  session: CanvasSession;
  /** 关闭协作弹窗。 */
  modeOpen: boolean;
  /** 更新关闭协作弹窗状态。 */
  setModeOpen: (open: boolean) => void;
  /** 版本活动弹窗。 */
  historyOpen: boolean;
  /** 更新版本活动弹窗状态。 */
  setHistoryOpen: (open: boolean) => void;
  /** 评论面板关联的节点。 */
  commentNode: string | null;
  /** 当前节点名称。 */
  commentLabel?: string;
  /** 待确认的提及评论。 */
  commentMention?: MentionTarget;
  historyLabels?: ReadonlyMap<string, string>;
  /** 更新评论目标。 */
  setCommentNode: (nodeId: string | null) => void;
  /** 冲突处理面板。 */
  conflictsOpen: boolean;
  /** 更新冲突面板状态。 */
  setConflictsOpen: (open: boolean) => void;
}) {
  const { t } = useTranslation("collab");
  const { comments, history, mode, conflicts } = session;
  const surface = session.collaboration;
  const undoResult = conflicts?.undoResult ?? null;
  const [lastComment, setLastComment] = useState({ node: commentNode, label: commentLabel });
  if (commentNode && (commentNode !== lastComment.node || commentLabel !== lastComment.label)) {
    setLastComment({ node: commentNode, label: commentLabel });
  }
  const commentOpen = commentNode !== null;
  const conflictDrafts = useMemo(
    () =>
      conflicts?.drafts.filter((edit) => edit.expired || edit.rejected || edit.conflict?.length) ??
      [],
    [conflicts?.drafts],
  );
  const conflictDialogOpen = conflictsOpen && conflictDrafts.length > 0;
  /** 最后一笔移出列表后，保留正文直到关闭动画结束。 */
  const [lastConflictDrafts, setLastConflictDrafts] = useState(conflictDrafts);
  if (conflictDialogOpen && lastConflictDrafts !== conflictDrafts) {
    setLastConflictDrafts(conflictDrafts);
  }
  useEffect(() => {
    if (conflictsOpen && !conflictDialogOpen) setConflictsOpen(false);
  }, [conflictDialogOpen, conflictsOpen, setConflictsOpen]);
  const displayed = conflictDialogOpen ? conflictDrafts : lastConflictDrafts;
  if (!surface) return null;
  return (
    <>
      {mode && hasCanvasCapability(session, "retire-collaboration") && (
        <CanvasModeDialog
          canvasId={surface.canvasId}
          active={false}
          open={modeOpen}
          onOpenChange={setModeOpen}
          beforeConfirm={session.commands.saveNow}
          onChanged={surface.finishRetirement}
          adapter={mode}
        />
      )}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent
          variant="chrome"
          className="flex max-h-[min(92dvh,750px)] flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-2xl"
        >
          <DialogHeader className="border-chrome-border relative shrink-0 gap-0.5 border-b bg-linear-to-r from-orange-300/15 to-transparent py-4 pr-12 pl-20">
            <img
              src={board}
              alt=""
              className="absolute top-1/2 left-4 size-13 -translate-y-1/2 object-contain motion-safe:animate-in motion-safe:zoom-in-90"
            />
            <DialogTitle className="text-lg font-semibold tracking-tight">
              {t("history.title")}
            </DialogTitle>
            <DialogDescription className="truncate text-xs">
              {session.state.title}
            </DialogDescription>
          </DialogHeader>
          {history && (
            <DialogSession open={historyOpen}>
              <CanvasVersionHistory
                canvasId={surface.canvasId}
                epoch={surface.epoch}
                adapter={history}
                nodeLabels={historyLabels}
                active={historyOpen}
                openCopy={
                  hasCanvasCapability(session, "preview-history") ? surface.openCopy : undefined
                }
                locate={(id) => {
                  const located = surface.locateNode(id);
                  if (located) setHistoryOpen(false);
                  return located;
                }}
              />
            </DialogSession>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={commentOpen}
        onOpenChange={(open) => {
          if (!open) setCommentNode(null);
        }}
      >
        <DialogContent
          variant="chrome"
          className="flex h-[min(90dvh,660px)] max-h-[94dvh] flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[530px]"
        >
          <DialogHeader className="border-chrome-border relative shrink-0 gap-0.5 border-b bg-linear-to-r from-orange-300/15 to-transparent py-4 pr-12 pl-20">
            <img
              src={monitor}
              alt=""
              draggable={false}
              className="absolute top-1/2 left-4 size-13 -translate-y-1/2 object-contain motion-safe:animate-in motion-safe:zoom-in-90"
            />
            <DialogTitle className="truncate text-lg font-semibold tracking-tight">
              {t("comments.title")}
            </DialogTitle>
            <DialogDescription title={lastComment.label} className="truncate text-[13px]">
              {lastComment.label?.trim() || t("comments.description")}
            </DialogDescription>
          </DialogHeader>
          {lastComment.node && comments && (
            <DialogSession open={commentOpen}>
              <CanvasCommentThread
                canvasId={surface.canvasId}
                nodeId={lastComment.node}
                epoch={surface.epoch}
                adapter={comments}
                active={commentOpen}
                mention={
                  commentOpen && commentMention?.nodeId === lastComment.node
                    ? commentMention
                    : undefined
                }
              />
            </DialogSession>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={undoResult !== null}
        onOpenChange={(open) => {
          if (!open) conflicts?.dismissUndo();
        }}
      >
        <DialogContent
          variant="chrome"
          className="flex max-h-[min(88svh,680px)] flex-col sm:max-w-lg"
        >
          <DialogHeader className="shrink-0 pr-8">
            <DialogTitle>
              {undoResult?.redo ? t("undo.redoTitle") : t("undo.undoTitle")}
            </DialogTitle>
            <DialogDescription>
              {undoResult?.redo
                ? undoResult.undoes
                  ? t("undo.redoChecked")
                  : t("undo.redoEmpty")
                : undoResult?.undoes
                  ? t("undo.undoChecked")
                  : t("undo.undoEmpty")}
            </DialogDescription>
          </DialogHeader>
          {undoResult?.undoes && (
            <div className="min-h-0 space-y-2 overflow-y-auto text-sm">
              {undoResult.changes?.flatMap((change) =>
                (change.action
                  ? [change.action === "create" ? t("undo.restoreObject") : t("undo.deleteObject")]
                  : Object.keys(change.fields ?? {})
                ).map((field) => (
                  <p key={`${change.kind}:${change.id}:${field}`}>
                    {undoResult.redo ? t("undo.redone") : t("undo.undone")} ·{" "}
                    {change.action ? field : conflictFieldName(field)} ·{" "}
                    {historyLabels?.get(change.id) || change.id}
                  </p>
                )),
              )}
              {undoResult.skipped?.map((item) => (
                <p key={`${item.kind}:${item.id}:${item.field}`}>
                  {t("undo.kept")} ·{" "}
                  {item.field ? conflictFieldName(item.field) : t("undo.structural")} ·{" "}
                  {historyLabels?.get(item.id) || item.id}
                </p>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={conflictDialogOpen} onOpenChange={setConflictsOpen}>
        <DialogContent
          variant="chrome"
          className="flex max-h-[min(91dvh,760px)] min-w-0 flex-col gap-0 p-0 motion-reduce:animate-none sm:max-w-2xl"
        >
          <DialogHeader className="border-chrome-border from-status-running/10 relative shrink-0 gap-1 border-b bg-linear-to-r to-transparent py-4 pr-12 pl-20">
            <img
              src={thinking}
              alt=""
              draggable={false}
              className="absolute top-1/2 left-4 size-13 -translate-y-1/2 object-contain motion-safe:animate-in motion-safe:zoom-in-90"
            />
            <DialogTitle className="text-lg font-semibold tracking-tight">
              {t("conflicts.title")}
            </DialogTitle>
            <DialogDescription className="flex min-w-0 items-center gap-2 text-xs">
              <span className="truncate">{session.state.title}</span>
              <span role="status" className="shrink-0 tabular-nums">
                {t("conflicts.count", { count: displayed.length })}
              </span>
            </DialogDescription>
          </DialogHeader>
          <DialogSession open={conflictDialogOpen}>
            <div className="grid min-h-0 gap-4 overflow-y-auto overscroll-contain p-3 sm:p-4">
              {conflicts &&
                displayed.map((edit) => (
                  <CollaborationConflict
                    key={edit.batch.opId}
                    edit={edit}
                    active={conflictDialogOpen}
                    labels={historyLabels}
                    hasNode={surface.hasNode}
                    resolve={conflicts.resolve}
                    locate={(id) => {
                      const located = surface.locateNode(id);
                      if (located) setConflictsOpen(false);
                      return located;
                    }}
                  />
                ))}
            </div>
          </DialogSession>
        </DialogContent>
      </Dialog>
    </>
  );
}
