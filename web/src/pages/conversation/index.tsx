import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { Loader2, MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import { ConfirmDialog } from "@/components/admin-ui/confirm-dialog";
import { RecordView } from "@/components/conversation/record-view";
import { Composer } from "@/components/home/composer";
import { ApplySample } from "@/components/miiqo/studio-samples";
import { useComposerModel } from "@/hooks/use-generation";
import { useComposerStore } from "@/store/composer";
import { Button } from "@/components/ui/button";
import { EmptyMark } from "@/components/home/empty-mark";
import { RenameDialog } from "@/components/home/rename-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { addResultAsReference } from "@/hooks/use-record-actions";
import { useConversationRecordsStore } from "@/store/conversation-records";
import { useConversationsStore } from "@/store/conversations";
import { dayTitle } from "@/utils/conversation/day";

function FirstShot() {
  const { t } = useTranslation("home");
  const { mode, promptLimit } = useComposerModel();
  const text = useComposerStore((s) => s.text);
  const sending = useComposerStore((s) => s.sending);
  const example = t(
    mode === "audio"
      ? "sample.chatAudio"
      : mode === "image"
        ? "sample.chatImage"
        : "sample.chatHint",
  );
  return (
    <EmptyMark
      title={t(mode === "audio" ? "sample.firstAudio" : "sample.firstChat")}
      hint={
        <>
          <p className="mb-4">{example}</p>
          <ApplySample
            draft={text}
            limit={promptLimit}
            disabled={sending}
            example={example}
            label={t(text.trim() ? "sample.appendPrompt" : "sample.chatSample")}
            onApply={(value) => useComposerStore.getState().fill(value)}
          />
        </>
      }
    />
  );
}

/**
 * 对话页：生成记录按日期分组、时间正序，打开时停在最新一条；输入卡片固定在页面底部，
 * 和创作页共用同一份模式、模型、参数与草稿。在这里发送会追加到当前对话。
 * 记录的结果状态来自任务库，断线重连后由对账补齐。
 */
export default function ConversationPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation("home");

  const conversation = useConversationsStore((state) => state.items.find((item) => item.id === id));
  const loadConversations = useConversationsStore((state) => state.load);
  const entry = useConversationRecordsStore((state) => state.byId[id]);
  const loadRecords = useConversationRecordsStore((state) => state.load);
  const loadMore = useConversationRecordsStore((state) => state.loadMore);

  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  /** 进入或切换对话时加载最新一页；已有缓存先显示缓存 */
  useEffect(() => {
    if (id) void loadRecords(id);
  }, [id, loadRecords]);

  const items = useMemo(() => entry?.items ?? [], [entry]);

  /** 切换对话直接定位最新一条。只追加新记录时跟随，向前翻页留在阅读位置。 */
  const last = useRef<{ conversation: string; newest: string; count: number } | null>(null);
  const newest = items.at(-1)?.id;
  useEffect(() => {
    const previous = last.current;
    if (!newest) {
      last.current = null;
      return;
    }
    const first = !previous || previous.conversation !== id;
    if (first || (newest !== previous.newest && items.length > previous.count)) {
      const instant = first || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({
        top: document.body.scrollHeight,
        behavior: instant ? "instant" : "smooth",
      });
    }
    last.current = { conversation: id, newest, count: items.length };
  }, [id, newest, items.length]);

  /**
   * 记录加载失败：对话被删除（62001）或网络异常。不能靠「列表里没有它」判断——
   * 刚在新对话页发送成功时列表还没刷新，会闪一下「不存在」。
   */
  const failed = entry?.status === "error";
  const title = conversation?.title ?? "";

  const confirmDelete = async () => {
    if (!conversation) return;
    setBusy(true);
    try {
      await useConversationsStore.getState().remove(conversation.id);
      useConversationRecordsStore.getState().drop(conversation.id);
      setDeleting(false);
      navigate("/", { replace: true });
    } catch {
      // 提示由请求层统一弹，确认框保持打开
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100svh-3.5rem)] w-full max-w-260 flex-col px-4 md:px-6">
      {!failed && (
        <header className="flex h-10 items-center gap-2">
          <h1 className="min-w-0 truncate text-sm font-medium">{title}</h1>
          {conversation && (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger
                aria-label={t("sample.chatActions")}
                className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 grid size-9 place-items-center rounded-lg outline-none focus-visible:ring-3"
              >
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={6} className="w-40">
                <DropdownMenuItem onClick={() => setRenaming(true)}>
                  <Pencil />
                  {t("conversations.rename")}
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
                  <Trash2 />
                  {t("sample.chatRemove")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </header>
      )}

      <div className="flex-1 pb-2" aria-live="polite">
        {failed ? (
          <EmptyMark
            error
            title={t("sample.chatFailed")}
            hint={
              <>
                <p>{t("sample.chatMissing")}</p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4 h-11 rounded-full px-5"
                  onClick={() => void loadRecords(id)}
                >
                  {t("sample.chatRetry")}
                </Button>
              </>
            }
          />
        ) : !entry || entry.status === "loading" ? (
          <div className="grid gap-6 pt-2" aria-busy>
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-60 w-96 max-w-full" />
          </div>
        ) : items.length === 0 ? (
          <FirstShot />
        ) : (
          <>
            {entry.next && (
              <div className="mb-4 flex justify-center">
                <button
                  type="button"
                  disabled={entry.loadingMore}
                  onClick={() => void loadMore(id)}
                  className="text-muted-foreground hover:text-foreground inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] disabled:opacity-60"
                >
                  {entry.loadingMore && <Loader2 className="size-3.5 motion-safe:animate-spin" />}
                  {t("sample.chatOlder")}
                </button>
              </div>
            )}
            {items.map((record, index) => {
              const day = dayTitle(record.createdAt);
              const newDay = index === 0 || dayTitle(items[index - 1].createdAt) !== day;
              return (
                <Fragment key={record.id}>
                  {newDay && (
                    <h2 className="mt-1 mb-4.5 text-[22px] font-semibold tracking-tight">{day}</h2>
                  )}
                  <RecordView
                    record={record}
                    conversationId={id}
                    conversationTitle={title}
                    onUseAsRef={addResultAsReference}
                  />
                </Fragment>
              );
            })}
          </>
        )}
      </div>

      <div className="from-background via-background sticky bottom-0 z-10 bg-linear-to-t via-70% to-transparent pt-4 pb-5">
        <Composer placement="dock" target={id} />
      </div>

      {conversation && (
        <RenameDialog
          open={renaming}
          title={conversation.title}
          onClose={() => setRenaming(false)}
          onSubmit={(next) => useConversationsStore.getState().rename(conversation.id, next)}
        />
      )}
      <ConfirmDialog
        open={deleting}
        title={t("conversations.deleteTitle", { title })}
        description={t("conversations.deleteDescription")}
        confirmLabel={t("conversations.delete")}
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
