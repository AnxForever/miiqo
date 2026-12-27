import { saveBlob } from "@/utils/canvas/download";
import { useTranslation } from "react-i18next";
import { GenerationMotion } from "@/components/miiqo/generation-motion";
import completed from "@/assets/auth/jump.webp";
import interrupted from "@/assets/auth/fail.webp";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Panel } from "@xyflow/react";
import { ArrowDownToLine, Download, FileArchive, Files } from "lucide-react";
import { toast } from "sonner";

import { ChromeButton, ChromePill, ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { DialogSession } from "@/components/dialog-session";
import { cn } from "@/lib/utils";
import { useDownloadTaskTarget } from "@/components/canvas-workbench/download-task-slot";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError } from "@/utils/requests/request";
import service from "@/utils/requests/service";
import type { SelectionMedia, selectionMediaManifest } from "@/utils/canvas/selection-media";

type Manifest = ReturnType<typeof selectionMediaManifest>;
type ArchiveItem = { asset_id: string; label: string };
type ArchiveStatus = {
  request_key: string;
  state: "queued" | "running" | "ready" | "failed" | "expired";
  total: number;
  processed: number;
  included: ArchiveItem[];
  failed: (ArchiveItem & { reason: string })[];
  message?: string;
};
type Submission = { request_key: string; items: ArchiveItem[] };

function archiveItems(files: readonly SelectionMedia[]): ArchiveItem[] {
  return files.map(({ assetId, label }) => ({
    asset_id: assetId,
    label: [...label].slice(0, 500).join(""),
  }));
}

function archivePending(state: ArchiveStatus["state"] | undefined) {
  return state === "queued" || state === "running";
}

function isArchiveStatus(status: ArchiveStatus | null): status is ArchiveStatus {
  return (
    typeof status?.request_key === "string" &&
    status.request_key.length > 0 &&
    ["queued", "running", "failed", "expired", "ready"].includes(status.state) &&
    Number.isFinite(status.total) &&
    Number.isFinite(status.processed) &&
    Array.isArray(status.included) &&
    Array.isArray(status.failed)
  );
}

export function useSelectionDownload(canvasId: string | undefined, readManifest: () => Manifest) {
  const { t } = useTranslation("canvas");
  const [open, setOpen] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const download = useRef<AbortController | null>(null);
  const activeToast = useRef<string | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      download.current?.abort();
      if (activeToast.current) toast.dismiss(activeToast.current);
    };
  }, [canvasId]);
  const [job, setJob] = useState<ArchiveStatus | null>(null);
  const [previous, setPrevious] = useState<ArchiveStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const submission = useRef<Submission | null>(null);
  const [acceptedItems, setAcceptedItems] = useState<ArchiveItem[]>([]);
  const submitting = useRef(false);
  /** 刚提交、打好后要自动保存的任务；页面重载后恢复出来的旧任务不在此列 */
  const autoSave = useRef<string | null>(null);
  const endpoint = canvasId ? `/canvas/${encodeURIComponent(canvasId)}/media-archives` : null;
  const jobEndpoint = endpoint && job ? `${endpoint}/${encodeURIComponent(job.request_key)}` : null;

  useEffect(() => {
    if (!endpoint) return;
    const control = new AbortController();
    void service
      .get<ArchiveStatus | null>(endpoint, undefined, { signal: control.signal, silent: true })
      .then((status) => {
        if (isArchiveStatus(status) && !control.signal.aborted)
          setJob((current) => current ?? status);
      })
      .catch(() => undefined);
    return () => control.abort();
  }, [endpoint]);

  useEffect(() => {
    if (!jobEndpoint || !archivePending(job?.state)) return;
    const control = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const status = await service.get<ArchiveStatus>(jobEndpoint, undefined, {
          signal: control.signal,
          silent: true,
          timeout: 10000,
        });
        if (control.signal.aborted) return;
        if (!isArchiveStatus(status) || status.request_key !== job?.request_key)
          throw new Error("Unexpected archive");
        setStatusError(false);
        setJob(status);
        if (!archivePending(status.state)) return;
      } catch (error) {
        if (control.signal.aborted) return;
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
          setJob(
            (current) =>
              current && { ...current, state: "expired", message: t("archive.unavailable") },
          );
          return;
        }
        setStatusError(true);
      }
      timer = setTimeout(poll, 1250);
    };
    timer = setTimeout(poll, 500);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [jobEndpoint, job?.state, job?.request_key, t]);

  const submit = async (items: ArchiveItem[], isRetry = false) => {
    if (
      !endpoint ||
      download.current ||
      submitting.current ||
      items.length === 0 ||
      items.length > 100
    )
      return null;
    const last = submission.current;
    const req =
      last && JSON.stringify(last.items) === JSON.stringify(items)
        ? last
        : { request_key: crypto.randomUUID(), items };
    submission.current = req;
    submitting.current = true;
    setBusy(true);
    try {
      const accepted = await service.post<ArchiveStatus>(endpoint, req);
      if (!active.current) return null;
      if (!isArchiveStatus(accepted)) {
        toast.error(t("archive.unknown"));
        return null;
      }
      setFileError(null);
      if (isRetry && job?.state === "ready") setPrevious(job);
      else if (!isRetry) setPrevious(null);
      setAcceptedItems(items);
      setJob(accepted);
      submission.current = null;
      setStatusError(false);
      autoSave.current = accepted.request_key;
      activeToast.current = archiveToastId(accepted.request_key);
      return accepted;
    } catch {
      return null;
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  /** 一步下载：点一下就提交打包，打好后自动保存；没有可打包的内容或已有任务在跑时只给提示 */
  const begin = async () => {
    const { files, skipped } = readManifest();
    if (files.length === 0) {
      toast.info(t("archive.empty"));
      return;
    }
    if (files.length > 100) {
      toast.error(t("archive.limit"));
      return;
    }
    if (saving || download.current) {
      setOpen(true);
      return;
    }
    if (archivePending(job?.state)) {
      toast.info(t("archive.active"));
      return;
    }
    const accepted = await submit(archiveItems(files));
    if (!accepted || !active.current || !archivePending(accepted.state)) return;
    toast.loading(t("archive.busy", { n: files.length }), {
      id: archiveToastId(accepted.request_key),
      description: skipped.length ? t("archive.skipped", { n: skipped.length }) : undefined,
    });
  };

  /** 文件就绪与浏览器开始保存是两个状态。只有拿到有效 ZIP 并触发下载后才提示成功。 */
  const saveFile = useCallback(
    async (task: ArchiveStatus) => {
      if (!endpoint || download.current || !active.current) return;
      const key = task.request_key;
      const request = new AbortController();
      download.current = request;
      const id = archiveToastId(key);
      activeToast.current = id;
      setSaving(true);
      setFileError(null);
      toast.loading(t("archive.updated"), { id });
      try {
        const blob = await service.get<Blob>(
          endpoint + "/" + encodeURIComponent(key) + "/file",
          undefined,
          {
            responseType: "blob",
            timeout: 600000,
            silent: true,
            signal: request.signal,
          },
        );
        if (request.signal.aborted) return;
        if (blob.type !== "application/zip" || !blob.size) throw new Error("Empty archive");
        saveBlob(blob, t("archive.name"));
        toast.success(t("archive.started", { n: task.included.length }), {
          id,
          description: task.failed.length
            ? t("archive.partial", { n: task.failed.length })
            : undefined,
        });
      } catch (error) {
        if (request.signal.aborted) return;
        const expired = error instanceof ApiError && [401, 403, 404].includes(error.status);
        if (expired) {
          setJob((current) =>
            current?.request_key === key ? { ...current, state: "expired" } : current,
          );
          setPrevious((current) => (current?.request_key === key ? null : current));
        } else setFileError(key);
        toast.error(t(expired ? "archive.unavailable" : "archive.downloadError"), {
          id,
          action: { label: t("archive.view"), onClick: () => setOpen(true) },
        });
      } finally {
        download.current = null;
        if (!request.signal.aborted) {
          activeToast.current = null;
          setSaving(false);
        }
      }
    },
    [endpoint, t],
  );

  const openJob = () => setOpen(true);
  useEffect(() => {
    const key = autoSave.current;
    if (!key || job?.request_key !== key || archivePending(job.state)) return;
    autoSave.current = null;
    if (job.state === "ready") {
      queueMicrotask(() => {
        if (active.current) void saveFile(job);
      });
    } else {
      activeToast.current = null;
      toast.error(job.message || t("archive.failed"), {
        id: archiveToastId(key),
        action: { label: t("archive.view"), onClick: () => setOpen(true) },
      });
    }
  }, [job, saveFile, t]);

  const retryItems =
    job?.state === "expired" || (job?.state === "failed" && !job.failed.length)
      ? acceptedItems
      : job?.failed.map(({ asset_id, label }) => ({ asset_id, label }));
  const canRetry =
    (job?.state === "ready" || job?.state === "failed" || job?.state === "expired") &&
    !!retryItems?.length;

  const description =
    job?.message ??
    (job?.state === "ready"
      ? job.failed.length
        ? t("archive.counts", { ready: job.included.length, failed: job.failed.length })
        : t("archive.archived", { n: job.included.length })
      : undefined);

  return {
    begin,
    entry: endpoint && job && <DownloadTaskEntry job={job} onClick={openJob} />,
    dialog: (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[90dvh] min-w-0 flex-col gap-4 overflow-hidden rounded-[24px] px-5 py-5 sm:max-w-md">
          <DialogSession open={open}>
            {job && (
              <>
                <DialogHeader className="flex-row items-center gap-4 pr-5 text-left">
                  <div className="shrink-0 [--render-glint:var(--preset)] [--render-ink:var(--foreground)] [--render-ease:ease-out]">
                    {archivePending(job.state) ? (
                      <GenerationMotion
                        media="video"
                        phase={job.state === "queued" ? "queued" : "running"}
                      />
                    ) : (
                      <img
                        className="size-16 object-contain"
                        src={job.state === "ready" && !fileError ? completed : interrupted}
                        alt=""
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <DialogTitle className="text-lg font-semibold">
                      {t(`archive.${job.state}`)}
                    </DialogTitle>
                    {description && (
                      <DialogDescription className="mt-1 text-sm leading-relaxed wrap-anywhere">
                        {description}
                      </DialogDescription>
                    )}
                  </div>
                </DialogHeader>
                {archivePending(job.state) && (
                  <div role="status" className="space-y-2">
                    {job.state === "running" && (
                      <ArchiveProgress processed={job.processed} total={job.total} />
                    )}
                    {(job.state === "running" || statusError) && (
                      <p className="text-muted-foreground flex justify-between gap-2 text-sm tabular-nums">
                        <span>{t(statusError ? "archive.connection" : "archive.processed")}</span>
                        {job.state === "running" && (
                          <span>
                            {job.processed} / {job.total}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                )}
                {fileError && (
                  <p role="alert" className="text-sm text-destructive">
                    {t("archive.downloadError")}
                  </p>
                )}
                {job.state === "expired" && !canRetry && (
                  <p className="text-muted-foreground text-sm">{t("archive.tryLater")}</p>
                )}
                {!!job.failed.length && (
                  <ul className="text-muted-foreground bg-muted/50 min-h-0 space-y-2 overflow-auto rounded-xl p-3 text-sm">
                    {job.failed.map((item) => (
                      <li key={item.asset_id} className="wrap-anywhere">
                        {item.label} · {item.reason}
                      </li>
                    ))}
                  </ul>
                )}
                {(canRetry || previous || job.state === "ready") && (
                  <DialogFooter>
                    {canRetry && (
                      <Button
                        variant="outline"
                        disabled={busy || saving}
                        onClick={() => void submit(retryItems ?? [], true)}
                      >
                        {t(job.failed.length ? "archive.retryFailed" : "archive.rebuild")}
                      </Button>
                    )}
                    {previous && (
                      <Button
                        variant="outline"
                        disabled={saving || busy || archivePending(job.state)}
                        onClick={() => void saveFile(previous)}
                      >
                        {t("archive.last")}
                      </Button>
                    )}
                    {job.state === "ready" && (
                      <Button disabled={saving || busy} onClick={() => void saveFile(job)}>
                        {t(
                          saving
                            ? "archive.saving"
                            : fileError === job.request_key
                              ? "archive.retrySave"
                              : "archive.save",
                        )}
                      </Button>
                    )}
                  </DialogFooter>
                )}
              </>
            )}
          </DialogSession>
        </DialogContent>
      </Dialog>
    ),
  };
}

/**
 * 右上角的「下载任务」入口：只有图标；打包中图标外绕一圈主题色进度环，失败时右上角挂红点，
 * 具体进度放在提示和无障碍名称里。
 * 有工作台槽位就挂进右上角那一组；嵌入式画布没有槽位，回退到画布自己的右上角。
 */
function DownloadTaskEntry({ job, onClick }: { job: ArchiveStatus; onClick: () => void }) {
  const { t } = useTranslation("canvas");
  const target = useDownloadTaskTarget();
  if (target === null) return null;
  const label = `${t("archive.entry")}${job.state === "queued" ? " · " + t("archive.queueShort") : ""}${
    job.state === "running" ? ` · ${job.processed}/${job.total}` : ""
  }`;
  const pill = (
    <ChromePill>
      <ChromeTooltip label={label} side="bottom">
        <ChromeButton
          aria-label={label}
          aria-haspopup="dialog"
          data-state={job.state}
          onClick={onClick}
        >
          <ArrowDownToLine />
          {archivePending(job.state) && <DownloadRing job={job} />}
          {(job.state === "failed" || job.failed.length > 0 || job.state === "expired") && (
            <span
              aria-hidden
              className="bg-destructive absolute top-1 right-1 size-2 rounded-full"
            />
          )}
        </ChromeButton>
      </ChromeTooltip>
    </ChromePill>
  );
  if (target) return createPortal(pill, target);
  return (
    <Panel position="top-right" className="nodrag nopan" data-overview-control>
      {pill}
    </Panel>
  );
}

/** 进度环：排队时是一段匀速转动的弧，运行中按已处理占比画满；只改 stroke 和旋转，不碰布局 */
function DownloadRing({ job }: { job: ArchiveStatus }) {
  const queued = job.state === "queued";
  const ratio = queued ? 0.25 : Math.max(0, Math.min(1, job.processed / (job.total || 1)));
  return (
    <span
      data-slot="download-ring"
      aria-hidden
      className={cn("pointer-events-none absolute inset-0", queued && "motion-safe:animate-spin")}
    >
      <svg viewBox="0 0 32 32" className="size-full! -rotate-90 fill-none" strokeWidth={2}>
        <circle cx={16} cy={16} r={14.5} className="stroke-foreground/10" />
        <circle
          cx={16}
          cy={16}
          r={14.5}
          pathLength={1}
          strokeDasharray={`${ratio} 1`}
          strokeLinecap="round"
          className="stroke-primary transition-[stroke-dasharray] duration-200 ease-out motion-reduce:transition-none"
        />
      </svg>
    </span>
  );
}

/** 打包进度条：自绘，填充色用主题色；只对 transform 做过渡，不动布局属性 */
function ArchiveProgress({ processed, total }: { processed: number; total: number }) {
  const { t } = useTranslation("canvas");
  const ratio = total > 0 ? Math.min(1, Math.max(0, processed / total)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={t("archive.progress")}
      aria-valuemin={0}
      aria-valuemax={total > 0 ? total : undefined}
      aria-valuenow={total > 0 ? Math.min(total, Math.max(0, processed)) : undefined}
      className="bg-muted h-2 w-full overflow-hidden rounded-full"
    >
      <div
        className="bg-primary h-full w-full origin-left transition-transform duration-200 ease-out motion-reduce:transition-none"
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  );
}

function archiveToastId(key: string) {
  return `archive-${key}`;
}

/**
 * 选区工具条上唯一的下载入口：只放图标，点开后在「打包为 ZIP」和「逐个下载」里选一种，
 * 每项右侧标出这种方式会下载几个文件。没有打包能力（拿不到画布 id）时不显示打包。
 */
export function SelectionDownloadMenu({
  zipCount,
  eachCount,
  onZip,
  onEach,
}: {
  zipCount: number;
  eachCount: number;
  onZip?: () => void;
  onEach: () => void;
}) {
  const { t } = useTranslation("canvas");
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={<ChromeButton size="lg" aria-label={t("archive.download")} aria-haspopup="menu" />}
      >
        <Download />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" sideOffset={10} className="w-52">
        {onZip && (
          <DropdownMenuItem disabled={zipCount === 0} onClick={onZip}>
            <FileArchive />
            {t("archive.zip")}
            <DropdownMenuShortcut className="tabular-nums">
              {t("archive.files", { count: zipCount })}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled={eachCount === 0} onClick={onEach}>
          <Files />
          {t("archive.each")}
          <DropdownMenuShortcut className="tabular-nums">
            {t("archive.files", { count: eachCount })}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
