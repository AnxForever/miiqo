import type { CanvasVersion } from "@/utils/canvas/collaboration-version";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LoaderCircle, Reply, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";

import type { CanvasCommentsAdapter } from "@/components/canvas-workbench/canvas-session";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/utils/requests/request";
import { cn } from "@/lib/utils";
import { formatDate } from "@/i18n/format";
import { useLocale } from "@/i18n/use-locale";
import { WritingLight } from "@/components/miiqo/writing-light";

import waiting from "@/assets/auth/think.webp";
import type { MentionTarget } from "./collaboration-mentions";
import { AuthorBadge, CommentRecipients, MENTION_LIMIT, type Member } from "./collaboration-people";

const accessDenied = (failure: unknown) =>
  failure instanceof ApiError &&
  ([401, 403, 404].includes(failure.status ?? 0) || failure.code === 30018);

type CommentPage = Awaited<ReturnType<CanvasCommentsAdapter["list"]>> & {
  keepHistory?: true;
  visited?: ReadonlySet<string>;
};

function mergeLatestComments(current: CommentPage | undefined, latest: CommentPage): CommentPage {
  if (!current?.keepHistory || !latest.before) return latest;
  const anchor = current.comments.findIndex((note) => note.id === latest.before);
  if (anchor === -1) return latest;
  return {
    ...latest,
    comments: [...latest.comments, ...current.comments.slice(anchor + 1)],
    usernames: { ...current.usernames, ...latest.usernames },
    before: current.before,
    visited: current.visited,
    keepHistory: true,
  };
}

type ThreadProps = {
  canvasId: string;
  nodeId: string;
  epoch: CanvasVersion;
  adapter: Omit<CanvasCommentsAdapter, "open">;
  mention?: MentionTarget;
  active?: boolean;
};

/** 画布、协作代数或节点变化时，同步重建草稿和请求生命周期。 */
export function CanvasCommentThread(props: ThreadProps) {
  return <Thread key={JSON.stringify([props.canvasId, props.epoch, props.nodeId])} {...props} />;
}

function Thread({ nodeId, adapter, mention, active = true }: ThreadProps) {
  const { t } = useTranslation("collab");
  const { locale } = useLocale();
  const [page, setPage] = useState<CommentPage>();
  const [body, setBody] = useState("");
  const [selected, setSelected] = useState<Member[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [access, setAccess] = useState(true);
  const request = useRef<Parameters<CanvasCommentsAdapter["add"]>[0] | null>(null);
  const sending = useRef(false);
  const earlier = useRef(false);
  const threadLife = useRef<AbortController | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const focusNote = useRef<HTMLElement>(null);
  const mentionSeen = useRef<string | null>(null);
  const refresh = useRef<(() => void) | null>(null);
  const lastCommit = useRef(0);
  const clearAccess = useCallback(() => {
    threadLife.current?.abort();
    setPage(undefined);
    setBody("");
    setSelected([]);
    request.current = null;
    setAccess(false);
  }, []);

  useEffect(() => {
    if (!active || !access) return;
    const controller = new AbortController();
    threadLife.current = controller;
    const { signal } = controller;
    let loading = false;
    const load = () => {
      if (loading || signal.aborted) return;
      loading = true;
      const commit = lastCommit.current;
      void adapter
        .list(nodeId, undefined, signal)
        .then((next) => {
          if (signal.aborted || commit !== lastCommit.current) return;
          setPage((current) => mergeLatestComments(current, next));
          setLoadFailed(false);
        })
        .catch((failure: unknown) => {
          if (signal.aborted) return;
          if (accessDenied(failure)) clearAccess();
          else if (commit === lastCommit.current) setLoadFailed(true);
        })
        .finally(() => {
          loading = false;
        });
    };
    refresh.current = load;
    load();
    const loadWhenVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    const timer = window.setInterval(loadWhenVisible, 5000);
    document.addEventListener("visibilitychange", loadWhenVisible);
    return () => {
      controller.abort();
      refresh.current = null;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", loadWhenVisible);
    };
  }, [active, access, adapter, clearAccess, nodeId]);

  const loadOlder = useCallback(async () => {
    const cursor = page?.before;
    const signal = threadLife.current?.signal;
    if (!cursor || earlier.current || !signal || signal.aborted) return;
    earlier.current = true;
    setLoadingOlder(true);
    setPage((current) =>
      current?.before === cursor ? { ...current, keepHistory: true } : current,
    );
    try {
      const result = await adapter.list(nodeId, cursor, signal);
      if (signal.aborted) return;
      setPage((current) => {
        if (current?.before !== cursor) return current;
        const shown = new Set(current.comments.map((note) => note.id));
        const visited = new Set(current.visited).add(cursor);
        return {
          ...current,
          comments: [...current.comments, ...result.comments.filter((note) => !shown.has(note.id))],
          usernames: { ...result.usernames, ...current.usernames },
          visited,
          before: result.before && visited.has(result.before) ? undefined : result.before,
        };
      });
      setOlderFailed(false);
    } catch (failure) {
      if (signal.aborted) return;
      if (accessDenied(failure)) clearAccess();
      else setOlderFailed(true);
    } finally {
      earlier.current = false;
      if (!signal.aborted) setLoadingOlder(false);
    }
  }, [adapter, clearAccess, nodeId, page?.before]);

  // 进入提及所在的历史页，失败后等待手动重试。隐藏的窗口和退出动画不确认已读。
  useEffect(() => {
    if (
      !active ||
      !mention ||
      !page ||
      mention.nodeId !== nodeId ||
      mentionSeen.current === mention.id
    )
      return;
    const reveal = () => {
      if (document.visibilityState !== "visible" || mentionSeen.current === mention.id) return;
      const note = focusNote.current;
      if (note) {
        note.scrollIntoView?.({ block: "center", behavior: "instant" });
        mentionSeen.current = mention.id;
        mention.onSeen();
      } else if (page.before && !olderFailed && !loadingOlder) {
        void loadOlder();
      }
    };
    reveal();
    document.addEventListener("visibilitychange", reveal);
    return () => document.removeEventListener("visibilitychange", reveal);
  }, [active, mention, nodeId, page, loadOlder, olderFailed, loadingOlder]);

  const mentionable = (page?.members ?? []).flatMap((id) => {
    const username = page?.usernames?.[id];
    return username ? [{ id, username }] : [];
  });
  const selectedLeft = selected.some(
    (person) => !mentionable.some((member) => member.id === person.id),
  );
  const length = Array.from(body).length;
  const canSend =
    active &&
    access &&
    !!body.trim() &&
    length <= 2000 &&
    !selectedLeft &&
    selected.length <= MENTION_LIMIT;
  const resetRequest = () => {
    request.current = null;
    setSendError(null);
  };
  const changeRecipients = (next: Member[]) => {
    resetRequest();
    setSelected(next);
  };

  const send = async () => {
    const signal = threadLife.current?.signal;
    if (!canSend || sending.current || !signal || signal.aborted) return;
    request.current ??= {
      nodeId,
      opId: crypto.randomUUID(),
      body: body.trim(),
      mentions: selected.map((person) => person.id),
    };
    sending.current = true;
    setBusy(true);
    setSendError(null);
    try {
      const result = await adapter.add(request.current, signal);
      if (signal.aborted) return;
      lastCommit.current++;
      setPage((current) =>
        current
          ? {
              ...current,
              comments: [result, ...current.comments.filter((note) => note.id !== result.id)],
            }
          : { comments: [result], members: [] },
      );
      resetRequest();
      setBody("");
      setSelected([]);
      if (listRef.current) listRef.current.scrollTop = 0;
      toast.success(t("comments.sent"));
    } catch (failure) {
      if (signal.aborted) return;
      if (accessDenied(failure)) clearAccess();
      else setSendError(failure instanceof Error ? failure.message : "");
    } finally {
      sending.current = false;
      if (!signal.aborted) setBusy(false);
    }
  };
  if (!access)
    return (
      <p role="status" className="text-muted-foreground px-5 py-8 text-center text-sm">
        {t("comments.noAccess")}
      </p>
    );
  const rows = page?.comments ?? [];
  const unavailable =
    !!mention && !!page && !page.before && !rows.some((row) => row.id === mention.id);
  const retryLoad = () => {
    if (olderFailed) void loadOlder();
    else refresh.current?.();
  };
  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain"
      data-slot="canvas-comment-thread"
    >
      <div
        ref={listRef}
        className="min-h-24 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2.5 py-2 [scrollbar-width:thin] sm:px-4"
        aria-label={t("comments.listLabel")}
        role="region"
      >
        {rows.map((note) => {
          const name =
            page?.usernames?.[note.authorId] ||
            note.authorUsername ||
            t("comments.accountUnavailable");
          const replyTo = mentionable.find((member) => member.id === note.authorId);
          const active = note.id === mention?.id;
          const sentTo = note.mentions?.map(
            (id) => page?.usernames?.[id] ?? t("comments.accountUnavailable"),
          );
          const validDate = !!note.createdAt && Number.isFinite(Date.parse(note.createdAt));
          return (
            <article
              key={note.id}
              ref={active ? focusNote : undefined}
              aria-current={active || undefined}
              tabIndex={active ? -1 : undefined}
              className={cn(
                "group relative flex min-w-0 items-start gap-2.5 rounded-2xl px-2.5 py-3 outline-none transition-colors sm:px-3",
                active ? "bg-orange-400/12 ring-1 ring-orange-500/45" : "hover:bg-chrome-hover",
              )}
            >
              <AuthorBadge id={note.authorId} name={name} />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 pr-7">
                  <span className="text-sm font-semibold wrap-anywhere">{name}</span>
                  {validDate && (
                    <time
                      dateTime={note.createdAt}
                      className="text-muted-foreground text-xs tabular-nums"
                      title={formatDate(note.createdAt, locale)}
                    >
                      {formatDate(note.createdAt, locale, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                  )}
                  {active && (
                    <span className="text-xs font-medium text-orange-800 dark:text-orange-300">
                      {t("comments.highlight")}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
                  {note.body}
                </p>
                {!!sentTo?.length && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {sentTo.map((username, i) => (
                      <span
                        key={i}
                        className="bg-sky-500/10 rounded-lg px-1.5 py-0.5 text-xs wrap-anywhere text-sky-800 dark:text-sky-200"
                      >
                        @{username}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {replyTo && (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={
                    busy ||
                    (!selected.some((member) => member.id === replyTo.id) &&
                      selected.length >= MENTION_LIMIT)
                  }
                  className="text-muted-foreground absolute top-1.5 right-1.5 rounded-full hover:text-foreground"
                  aria-label={t("comments.reply", { username: name })}
                  title={t("comments.reply", { username: name })}
                  onClick={() => {
                    if (!selected.some((member) => member.id === replyTo.id))
                      changeRecipients([...selected, replyTo]);
                    bodyRef.current?.focus();
                  }}
                >
                  <Reply />
                </Button>
              )}
            </article>
          );
        })}
        {!rows.length && !loadFailed && (
          <div
            role="status"
            className="text-muted-foreground flex min-h-28 flex-col items-center justify-center gap-2 p-4 text-center text-sm"
          >
            {page ? (
              <img
                src={waiting}
                width="78"
                height="78"
                className="size-20 object-contain motion-safe:animate-in motion-safe:zoom-in-90"
                alt=""
              />
            ) : (
              <LoaderCircle className="size-5 motion-safe:animate-spin" />
            )}
            {page ? t("comments.empty") : t("comments.loading")}
          </div>
        )}
        {page?.before && !olderFailed && (
          <div className="flex justify-center">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground rounded-full text-xs"
              disabled={loadingOlder}
              onClick={() => void loadOlder()}
            >
              {loadingOlder && <LoaderCircle className="motion-safe:animate-spin" />}
              {loadingOlder
                ? t(mention ? "comments.jump" : "comments.olderLoading")
                : t("comments.loadOlder")}
            </Button>
          </div>
        )}
      </div>
      {(loadFailed || olderFailed || unavailable) && (
        <div className="flex shrink-0 items-center gap-2 px-4 pb-2">
          <p role="alert" className="text-destructive min-w-0 flex-1 text-sm">
            {t(
              olderFailed
                ? "comments.olderFailed"
                : loadFailed
                  ? "comments.loadFailed"
                  : "comments.unavailable",
            )}
          </p>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={loadingOlder}
            onClick={retryLoad}
          >
            <RefreshCw />
            {t("comments.retry")}
          </Button>
        </div>
      )}
      <form
        className="border-chrome-border bg-chrome/60 grid max-h-[65dvh] min-w-0 shrink-0 gap-2 overflow-y-auto border-t p-3.5 [scrollbar-width:thin] sm:p-4"
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div className="relative">
          <WritingLight />
          <Textarea
            ref={bodyRef}
            aria-label={t("comments.bodyLabel")}
            placeholder={t("comments.placeholder")}
            className="bg-background/75 max-h-32 min-h-20 resize-none rounded-2xl px-3.5 py-3 leading-relaxed focus-visible:ring-orange-400/40 max-sm:text-base"
            value={body}
            disabled={busy}
            aria-invalid={length > 2000 || undefined}
            onChange={(event) => {
              resetRequest();
              setBody(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229 || event.defaultPrevented)
                return;
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                if (!event.repeat) void send();
              }
            }}
          />
        </div>
        <CommentRecipients
          members={mentionable}
          selected={selected}
          disabled={busy}
          onChange={changeRecipients}
        />
        {selectedLeft && (
          <p role="alert" className="text-destructive text-xs">
            {t("comments.left")}
          </p>
        )}
        {length > 2000 && (
          <p role="alert" className="text-destructive text-xs">
            {t("comments.overLimit")}
          </p>
        )}
        {sendError !== null && (
          <p role="alert" className="text-destructive text-sm wrap-anywhere">
            {sendError || t("comments.sendFailed")}
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "text-muted-foreground text-xs tabular-nums",
              length > 2000 && "text-destructive",
            )}
          >
            {!page && !loadFailed ? t("comments.waiting") : length + " / 2,000"}
          </span>
          <Button
            type="submit"
            className="rounded-full px-4 max-sm:min-h-10"
            title={t("comments.allowSend")}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            disabled={busy || !canSend}
          >
            {busy ? <LoaderCircle className="motion-safe:animate-spin" /> : <Send />}
            {t(
              busy
                ? "comments.sending"
                : sendError !== null
                  ? "comments.retrySend"
                  : "comments.send",
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
