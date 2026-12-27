import type { CanvasVersion } from "@/utils/canvas/collaboration-version";

import i18n from "i18next";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Crosshair,
  Eye,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";

import waiting from "@/assets/auth/think.webp";
import { ApiError } from "@/utils/requests/request";
import { AuthorBadge } from "./collaboration-people";
import type { CanvasHistoryEntry } from "@/api/canvas/collaboration";
import type { CanvasHistoryAdapter } from "@/components/canvas-workbench/canvas-session";
import type { CanvasDetailDto } from "@/api/canvas/type";
import { SharedCanvasScene } from "@/components/canvas-editor/shared-scene";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { useLocale } from "@/i18n/use-locale";

/** 在渲染时调用：按当前界面语言描述一次保存改了什么 */
function describeActivity(targets: CanvasHistoryEntry["targets"]) {
  const first = targets[0];
  if (!first) return i18n.t("collab:history.savedCanvas");
  if (targets.every(({ action, kind }) => action === first.action && kind === first.kind)) {
    return i18n.t(`collab:history.batch.${first.action}.${first.kind}`, { count: targets.length });
  }
  return i18n.t("collab:history.editedItems", { count: targets.length });
}

function groupActivityByDate(locale: Locale, rows: CanvasHistoryEntry[] = []) {
  const days = new Map<string, CanvasHistoryEntry[]>();
  for (const entry of rows) {
    const date = new Date(entry.createdAt);
    const label = Number.isNaN(date.getTime())
      ? i18n.t("collab:history.unknownDate")
      : formatDate(date, locale, { dateStyle: "long" });
    const entries = days.get(label);
    if (entries) entries.push(entry);
    else days.set(label, [entry]);
  }
  return [...days];
}

type HistoryProps = {
  canvasId: string;
  epoch: CanvasVersion;
  locate: (id: string) => boolean;
  openCopy?: (id: string) => void;
  adapter: Omit<CanvasHistoryAdapter, "open">;
  nodeLabels?: ReadonlyMap<string, string>;
  active?: boolean;
};

export function CanvasVersionHistory(props: HistoryProps) {
  return (
    <HistorySession
      key={JSON.stringify([props.canvasId, props.epoch, !!props.openCopy])}
      {...props}
    />
  );
}

type HistoryAction = "refresh" | "loadOlder" | "preview" | "copy";
type HistoryError = "loadFailed" | "olderFailed" | "previewFailed" | "copyFailed" | "notOnCanvas";

function HistorySession({ locate, openCopy, adapter, nodeLabels, active = true }: HistoryProps) {
  const { t } = useTranslation("collab");
  const { locale } = useLocale();
  const [rows, setRows] = useState<CanvasHistoryEntry[]>();
  const [before, setBefore] = useState<CanvasVersion>();
  const [pending, setPending] = useState<HistoryAction | null>(null);
  const [error, setError] = useState<HistoryError>();
  const [access, setAccess] = useState(true);
  const [snapshot, setSnapshot] = useState<CanvasDetailDto>();
  const [confirmCopy, setConfirmCopy] = useState(false);
  const [copies, setCopies] = useState<Record<string, string>>({});
  const copyOps = useRef(new Map<CanvasVersion, string>());
  const session = useRef<AbortController | null>(null);
  const locked = useRef(false);
  const historyList = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const origin = useRef<{ button: HTMLButtonElement; top: number } | null>(null);
  const [previewRevision, setPreviewRevision] = useState<CanvasVersion>();
  const busy = !!pending;

  const handleError = useCallback((failure: unknown, reason: HistoryError) => {
    if (
      failure instanceof ApiError &&
      (failure.status === 401 ||
        failure.status === 403 ||
        failure.code === 30018 ||
        (failure.status === 404 && reason === "loadFailed"))
    ) {
      session.current?.abort();
      setRows(undefined);
      setSnapshot(undefined);
      setAccess(false);
      return;
    }
    setError(reason);
  }, []);

  useEffect(() => {
    if (!active || !access) return;
    const controller = new AbortController();
    session.current = controller;
    void adapter.list(undefined, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setRows(page.entries);
        setBefore(page.before);
        setError(undefined);
      },
      (failure) => {
        if (!controller.signal.aborted) handleError(failure, "loadFailed");
      },
    );
    return () => controller.abort();
  }, [adapter, handleError, active, access]);

  /** 列表留在原来的 DOM 中，退回时恢复展开项、焦点和原先的滚动位置。 */
  useLayoutEffect(() => {
    if (snapshot) {
      heading.current?.focus({ preventScroll: true });
    } else if (origin.current && historyList.current) {
      historyList.current.scrollTop = origin.current.top;
      origin.current.button.focus({ preventScroll: true });
      origin.current = null;
    }
  }, [snapshot]);

  const run = async (action: HistoryAction, operation: (signal: AbortSignal) => Promise<void>) => {
    const signal = session.current?.signal;
    if (!signal || signal.aborted || locked.current || !active) return;
    locked.current = true;
    setPending(action);
    setError(undefined);
    try {
      await operation(signal);
    } catch (failure) {
      const reasons = {
        refresh: "loadFailed",
        loadOlder: "olderFailed",
        preview: "previewFailed",
        copy: "copyFailed",
      } as const;
      if (!signal.aborted) handleError(failure, reasons[action]);
    } finally {
      locked.current = false;
      if (!signal.aborted) setPending(null);
    }
  };
  const load = (older: boolean) =>
    run(older ? "loadOlder" : "refresh", async (signal) => {
      const page = await adapter.list(older ? before : undefined, signal);
      if (signal.aborted) return;
      setRows((previous) => {
        if (!older || !previous) return page.entries;
        const seen = new Set(previous.map((entry) => String(entry.revision)));
        return [...previous, ...page.entries.filter((entry) => !seen.has(String(entry.revision)))];
      });
      setBefore(older && page.before === before ? undefined : page.before);
      if (!older && historyList.current) historyList.current.scrollTop = 0;
    });
  const preview = (revision: CanvasVersion, button: HTMLButtonElement) =>
    run("preview", async (signal) => {
      setPreviewRevision(revision);
      const next = await adapter.snapshot(revision, signal);
      if (signal.aborted) return;
      origin.current = { button, top: historyList.current?.scrollTop ?? 0 };
      setSnapshot(next);
    });
  const copy = (revision: CanvasVersion) =>
    run("copy", async (signal) => {
      const opId = copyOps.current.get(revision) ?? crypto.randomUUID();
      copyOps.current.set(revision, opId);
      const result = await adapter.copy(revision, opId, signal);
      if (signal.aborted) return;
      setCopies((current) => ({ ...current, [revision]: String(result.id) }));
      setConfirmCopy(false);
    });

  if (!access)
    return (
      <p role="status" className="text-muted-foreground p-8 text-center text-sm">
        {t("history.noAccess")}
      </p>
    );
  const copyId = snapshot && copies[snapshot.version];
  const loading = !rows && !error;
  const feedback = error && (
    <p role="alert" className="text-destructive px-5 py-2 text-sm">
      {t(`history.${error}`)}
    </p>
  );
  return (
    <>
      <div hidden={!!snapshot} className="flex min-h-0 flex-col">
        <div
          ref={historyList}
          role="region"
          aria-label={t("history.listLabel")}
          aria-busy={loading || pending === "refresh" || pending === "loadOlder"}
          className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-3 py-4 [scrollbar-width:thin] sm:px-5"
        >
          {groupActivityByDate(locale, rows).map(([day, entries]) => (
            <section key={day}>
              <h3 className="text-muted-foreground mb-2 px-2 text-xs font-semibold">{day}</h3>
              <ul>
                {entries.map((entry) => (
                  <VersionActivityRow
                    key={entry.revision}
                    entry={entry}
                    busy={busy}
                    nodeLabels={nodeLabels}
                    previewing={pending === "preview" && entry.revision === previewRevision}
                    onLocate={(id) => setError(locate(id) ? undefined : "notOnCanvas")}
                    onPreview={openCopy ? preview : undefined}
                  />
                ))}
              </ul>
            </section>
          ))}
          {!rows?.length && !error && (
            <div
              role="status"
              className="text-muted-foreground grid min-h-40 place-content-center justify-items-center gap-2 text-sm"
            >
              {rows ? (
                <img
                  width={78}
                  height={78}
                  src={waiting}
                  alt=""
                  className="size-20 object-contain"
                />
              ) : (
                <LoaderCircle className="size-5 motion-safe:animate-spin" />
              )}
              <p>{t(rows ? "history.empty" : "history.loading")}</p>
            </div>
          )}
        </div>
        {!snapshot && feedback}
        <div className="border-chrome-border flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-3 sm:px-5">
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            disabled={busy || loading}
            onClick={() => void load(false)}
          >
            <RefreshCw className={pending === "refresh" ? "motion-safe:animate-spin" : undefined} />
            {t("history.refresh")}
          </Button>
          {before !== undefined && (
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={busy}
              onClick={() => void load(true)}
            >
              {pending === "loadOlder" && <LoaderCircle className="motion-safe:animate-spin" />}
              {t("history.loadOlder")}
            </Button>
          )}
        </div>
      </div>
      {snapshot && openCopy && (
        <div data-slot="canvas-history-preview" className="flex min-h-0 flex-col">
          <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-width:thin] sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                tabIndex={-1}
                ref={heading}
                className="min-w-0 text-sm font-semibold wrap-anywhere outline-none"
              >
                {t("history.previewHeading", { revision: snapshot.version })}
              </h3>
              <span className="text-muted-foreground text-xs">
                {t("history.nodeCount", { count: snapshot.graph.nodes.length })} ·{" "}
                {t("history.connectionCount", { count: snapshot.graph.edges.length })}
              </span>
            </div>
            <div className="border-chrome-border relative h-[clamp(160px,32dvh,320px)] overflow-hidden sm:h-[clamp(160px,43dvh,420px)] rounded-2xl border">
              <SharedCanvasScene graph={snapshot.graph} embedded overlay={() => null} />
            </div>
            <span className="text-muted-foreground truncate text-sm" title={snapshot.title}>
              {snapshot.title}
            </span>
            {confirmCopy && (
              <p role="status" className="bg-chrome-hover rounded-xl p-3 text-sm leading-relaxed">
                {t("history.copyNotice")}
              </p>
            )}
            {copyId && (
              <p role="status" className="text-status-success flex items-center gap-1.5 text-sm">
                <Check className="size-4" />
                {t("history.copied")}
              </p>
            )}
          </div>
          {feedback}
          <div className="border-chrome-border flex shrink-0 flex-col-reverse gap-1.5 border-t px-3 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full"
              disabled={busy}
              onClick={() => {
                if (!confirmCopy) setSnapshot(undefined);
                setConfirmCopy(false);
                setError(undefined);
              }}
            >
              {!confirmCopy && <ArrowLeft />}
              {t(confirmCopy ? "history.discardCopy" : "history.backToList")}
            </Button>
            {copyId ? (
              <Button size="sm" className="rounded-full" onClick={() => openCopy(copyId)}>
                {t("history.openCopy")}
                <ArrowUpRight />
              </Button>
            ) : confirmCopy ? (
              <Button
                size="sm"
                className="rounded-full"
                disabled={busy}
                onClick={(event) => {
                  if (event.detail <= 1) void copy(snapshot.version);
                }}
              >
                {busy && <LoaderCircle className="motion-safe:animate-spin" />}
                {t(
                  busy
                    ? "history.copying"
                    : error === "copyFailed"
                      ? "history.retryCopy"
                      : "history.confirmCopy",
                )}
              </Button>
            ) : (
              <Button size="sm" className="rounded-full" onClick={() => setConfirmCopy(true)}>
                <Copy />
                {t("history.saveCopy")}
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function VersionActivityRow({
  entry,
  onLocate,
  onPreview,
  previewing,
  nodeLabels,
  busy,
}: {
  entry: CanvasHistoryEntry;
  onLocate: (id: string) => void;
  onPreview?: (revision: CanvasVersion, button: HTMLButtonElement) => void;
  previewing: boolean;
  nodeLabels?: ReadonlyMap<string, string>;
  busy: boolean;
}) {
  const { t } = useTranslation("collab");
  const { locale } = useLocale();
  const date = new Date(entry.createdAt);
  const author =
    entry.authorUsername?.trim() ||
    (entry.authorId ? t("history.accountUnavailable") : t("history.system"));
  return (
    <li className="relative py-0.5">
      <details className="group rounded-xl open:bg-chrome-hover">
        <summary className="hover:bg-chrome-hover focus-visible:ring-ring/60 flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl px-2 py-2.5 focus-visible:ring-2 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
          <AuthorBadge id={entry.authorId || "system"} name={author} />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-sm leading-5 font-medium">{describeActivity(entry.targets)}</span>
            <span className="text-muted-foreground flex flex-wrap items-baseline gap-x-2 text-xs">
              <span className="max-w-full wrap-anywhere">{author}</span>
              <span className="whitespace-nowrap">
                {t("history.revision", { revision: entry.revision })}
              </span>
              {!Number.isNaN(date.getTime()) && (
                <time className="whitespace-nowrap tabular-nums" dateTime={entry.createdAt}>
                  {formatDate(date, locale, { timeStyle: "medium" })}
                </time>
              )}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0 motion-safe:transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="border-chrome-border mx-3 border-t py-1.5">
          {entry.targets.length > 0 ? (
            <ul className="divide-chrome-border divide-y">
              {entry.targets.map(({ id, kind, action }) => (
                <li
                  key={`${kind}:${id}`}
                  className="flex min-h-10 items-center justify-between gap-2 text-xs"
                >
                  <span className="grid min-w-0 gap-0.5 py-1">
                    <span>
                      {t("history.targetChange", {
                        action: t(`history.actions.${action}`),
                        target: t(`history.targets.${kind}`),
                      })}
                    </span>
                    <span className="text-muted-foreground wrap-anywhere">
                      {kind !== "edge" && action !== "delete" ? nodeLabels?.get(id) || id : id}
                    </span>
                  </span>
                  {kind !== "edge" && action !== "delete" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-full"
                      aria-label={t("history.locateTarget", {
                        target: t(`history.targets.${kind}`),
                        id: nodeLabels?.get(id) || id,
                      })}
                      disabled={busy}
                      onClick={() => onLocate(id)}
                    >
                      <Crosshair />
                      {t("history.locate")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground py-2 text-xs">{t("history.noChanges")}</p>
          )}
          {onPreview && (
            <div className="flex justify-end py-1">
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={busy}
                aria-label={t("history.previewButton", { revision: entry.revision })}
                onClick={(event) => onPreview(entry.revision, event.currentTarget)}
              >
                {previewing ? <LoaderCircle className="motion-safe:animate-spin" /> : <Eye />}
                {previewing
                  ? t("history.previewing", { revision: entry.revision })
                  : t("history.preview")}
              </Button>
            </div>
          )}
        </div>
      </details>
    </li>
  );
}
