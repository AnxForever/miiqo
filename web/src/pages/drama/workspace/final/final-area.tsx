import { useTranslation } from "react-i18next";
import { EmptyMark } from "@/components/home/empty-mark";
import { GenerationMotion } from "@/components/miiqo/generation-motion";
import { Button } from "@/components/ui/button";
import { normalizeProgress } from "@/utils/tasks/node-view";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ExportSpec } from "@/api/drama/type";
import { TimelineEditor } from "@/components/timeline-editor";
import { finalFileName } from "@/components/drama/final-file";
import { useSharedWorkspace } from "@/hooks/use-shared-workspace";
import { DURATION, EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { segmentKey, useDramaSegmentsStore } from "@/store/drama-segments";
import { useDramaTimelineStore } from "@/store/drama-timeline";
import { saveMediaFile } from "@/utils/canvas/download";
import { finalState } from "@/utils/drama/compose";
import { jobConflictReason } from "@/utils/drama/jobs";
import { reloadSegments } from "@/utils/drama/segment-events";
import type { WorkspaceStage } from "@/utils/drama/stages";
import { composeReason } from "@/utils/drama/timeline";

import { useCompose } from "../../use-compose";
import { useWorkspace } from "../context";

import { ExportDialog } from "./export-dialog";
import {
  composedExportUrl,
  readSpec,
  sameSpec,
  summarizeExport,
  writeSpec,
  type ExportPhase,
} from "./export-flow";
import { FinalBar } from "./final-bar";
import { readFullscreen, writeFullscreen } from "./fullscreen";
import { useFinalHost } from "./use-final-host";
import { useFinalTour } from "./use-final-tour";

const NO_SEGMENTS: never[] = [];

/** 片场改动多久没有新变化才去对账（毫秒）：生成中片段状态推送很频繁，只在内容稳定后对一次 */
const RESYNC_DELAY = 600;

/**
 * 成片：剪辑台。素材 / 属性、预览和多轨时间线都在通用的多轨编辑器里，这里只负责短剧的部分：
 * 打开和对账时间线、自动保存、片场同步提示，以及顶栏的导出。
 * 只在当前集接收下载和选择事件。切换分集后，已提交的合成仍由服务端完成。
 */
export function FinalArea(props: FinalAreaProps) {
  const { drama } = useWorkspace();
  const shared = useSharedWorkspace();
  return <EpisodeEditor key={drama.id + ":" + props.ep + ":" + !!shared} {...props} />;
}

type FinalAreaProps = {
  ep: number;
  onGo: (stage: WorkspaceStage, ep?: number) => void;
};

function EpisodeEditor({ ep, onGo }: FinalAreaProps) {
  const { t } = useTranslation("timeline");
  const shared = useSharedWorkspace();
  const { drama, jobs, applyEpisode, reportSave, refresh } = useWorkspace();
  const episode = drama.episodes.find((item) => item.no === ep) ?? drama.episodes[0];
  const no = episode?.no ?? 0;
  const ownSegments =
    useDramaSegmentsStore((state) => state.byEpisode[segmentKey(drama.id, no)]) ?? NO_SEGMENTS;
  const segments = shared ? (shared.segments[no] ?? NO_SEGMENTS) : ownSegments;

  const status = useDramaTimelineStore((state) => state.status);
  const readOnly = useDramaTimelineStore((state) => state.readOnly);
  const timeline = useDramaTimelineStore((state) => state.timeline);
  const invalidIds = useDramaTimelineStore((state) => state.invalid);
  const assetMap = useDramaTimelineStore((state) => state.assets);
  const sync = useDramaTimelineStore((state) => state.sync);
  const save = useDramaTimelineStore((state) => state.save);
  const savedCount = useDramaTimelineStore((state) => state.savedCount);
  const history = useDramaTimelineStore((state) => state.history);
  const editor = useDramaTimelineStore.getState;

  const { compose } = useCompose(drama.id);
  /** 导出走到哪一步；弹窗关掉流程照跑 */
  const [phase, setPhase] = useState<ExportPhase>({ kind: "idle" });
  const [exportOpen, setExportOpen] = useState(false);
  /** 导出规格：按浏览器记住上次的选择 */
  const [spec, setSpec] = useState<ExportSpec>(readSpec);
  const changeSpec = (next: ExportSpec) => {
    setSpec(next);
    writeSpec(next);
  };

  const [attempt, setAttempt] = useState(0);
  const [segmentStatus, setSegmentStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [blocked, setBlocked] = useState(false);
  const requestedKey = drama.id + ":" + no;
  const current = useDramaTimelineStore(
    (state) => state.key === requestedKey && state.readOnly === !!shared,
  );
  const ready = current && status === "ready" && (!!shared || segmentStatus === "ready");
  const retryLoad = () => {
    setBlocked(false);
    setSegmentStatus("loading");
    setAttempt((n) => n + 1);
  };
  useEffect(() => {
    if (no <= 0 || shared) return;
    let active = true;
    void reloadSegments(drama.id, no).then((ok) => {
      if (active) setSegmentStatus(ok ? "ready" : "failed");
    });
    void editor()
      .open(drama.id, no)
      .then(() => {
        if (active && editor().key !== requestedKey) setBlocked(true);
      });
    return () => {
      active = false;
    };
  }, [drama.id, no, requestedKey, shared, editor, attempt]);

  useEffect(() => {
    if (no <= 0 || !shared) return;
    let active = true;
    void editor()
      .openShared(requestedKey, segments)
      .then(() => {
        if (active && !editor().readOnly) setBlocked(true);
      });
    return () => {
      active = false;
    };
  }, [no, shared, requestedKey, segments, editor, attempt]);

  /** 剪辑台铺满窗口（盖住工作区顶栏和分集栏）；按浏览器记住上次的选择 */
  const [fullscreen, setFullscreen] = useState(readFullscreen);
  const reduceMotion = useReducedMotion();
  const toggleFullscreen = () => {
    const next = !fullscreen;
    writeFullscreen(next);
    setFullscreen(next);
  };
  /** 顶栏「片场更新」点某一条：让编辑器选中并定位到那一段（nonce 每次加一） */
  const [focus, setFocus] = useState<{ clipId: string; nonce: number } | undefined>();
  const transfer = useRef<AbortController | null>(null);
  const busyExport = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    transfer.current = controller;
    return () => controller.abort();
  }, []);
  const downloadFinal = useCallback(
    async (url: string, direct: boolean) => {
      const signal = transfer.current?.signal;
      if (!signal || signal.aborted) return;
      setPhase({ kind: "downloading", direct });
      try {
        await saveMediaFile(url, finalFileName(drama.title, no), signal);
        if (!signal.aborted) setPhase({ kind: "done", url, direct });
      } catch {
        if (!signal.aborted)
          setPhase({
            kind: "failed",
            at: "downloading",
            message: t("export.downloadError"),
            url,
            direct,
          });
      } finally {
        busyExport.current = false;
      }
    },
    [drama.title, no, t],
  );

  // 只跟踪本次导出的任务。其他集的进度和同一集的历史任务都不能改变弹窗。
  const job =
    phase.kind === "composing" && phase.jobId
      ? jobs.find((item) => item.id === phase.jobId)
      : undefined;
  const progress = job?.status === "running" ? normalizeProgress(job.progress) : null;
  if (job && (job.status === "failed" || job.status === "canceled")) {
    const message =
      job.status === "canceled"
        ? t("export.cancelled")
        : job.errorMessage || t("export.renderError");
    setPhase({ kind: "failed", at: "composing", message });
  }
  useEffect(() => {
    if (phase.kind === "failed" || phase.kind === "idle") busyExport.current = false;
    if (phase.kind !== "composing" || !phase.jobId) return;
    const url = composedExportUrl(job, episode, spec, phase.previousAssetId);
    if (!url) return;
    // 等本轮任务状态提交后再触发浏览器下载，清理中取消尚未开始的操作。
    let active = true;
    queueMicrotask(() => {
      if (active) void downloadFinal(url, false);
    });
    return () => {
      active = false;
    };
  }, [job, phase, episode, spec, downloadFinal]);

  // 片场改了采用、增删片段、改顺序：内容稳定后对账一次
  const signature = segments
    .map(
      (s) =>
        `${s.id}:${s.seq}:${s.seconds}:${s.chosenTaskId}:${s.takes
          .filter((t) => t.status === "succeeded")
          .map((t) => t.taskId)
          .join(",")}`,
    )
    .join("|");
  const lastSignature = useRef<string | null>(null);
  useEffect(() => {
    if (shared || !ready) return;
    if (lastSignature.current === null || lastSignature.current === signature) {
      lastSignature.current = signature;
      return;
    }
    lastSignature.current = signature;
    const timer = setTimeout(() => void editor().resync(), RESYNC_DELAY);
    return () => clearTimeout(timer);
  }, [signature, shared, ready, editor]);
  useEffect(() => {
    lastSignature.current = null;
  }, [drama.id, no]);

  // 保存状态汇报给顶栏；离开成片页时清掉
  useEffect(() => {
    reportSave("timeline", save);
  }, [save, reportSave]);
  useEffect(() => () => reportSave("timeline", "saved"), [reportSave]);

  // 保存过时间线：已有的成片随之过期（后端同时让片段版本自增）
  //    只认这次进来之后的保存：计数在编辑器里跨集累计
  const handledSaves = useRef(savedCount);
  useEffect(() => {
    if (savedCount === handledSaves.current) return;
    handledSaves.current = savedCount;
    if (current && episode?.final && !episode.finalStale)
      applyEpisode(episode.no, { finalStale: true });
  }, [savedCount, current, episode, applyEpisode]);

  const assets = useMemo(() => new Map(Object.entries(assetMap)), [assetMap]);
  const invalid = useMemo(() => new Set(invalidIds), [invalidIds]);
  const syncIds = useMemo(
    () => new Set(sync.flatMap((item) => (item.clip ? [item.clip.id] : []))),
    [sync],
  );
  const imports = useMemo(
    () => timeline.imports.flatMap((id) => (assetMap[id] ? [assetMap[id]] : [])),
    [timeline.imports, assetMap],
  );
  const goStudio = useCallback(() => onGo("studio", no), [onGo, no]);
  const host = useFinalHost({
    canvasId: drama.canvasId,
    segments,
    timeline,
    assets,
    invalid,
    syncIds,
    imports,
    readOnly,
    onGoStudio: goStudio,
  });
  // 编辑器只认轨道；删除名单、已导入由短剧自己维护
  const editorTimeline = useMemo(() => ({ tracks: timeline.tracks }), [timeline.tracks]);
  /** 导出单：时长、各轨段数、会跳过的片段、封面 */
  const exportSummary = useMemo(
    () => summarizeExport(editorTimeline, host.resolve),
    [editorTimeline, host.resolve],
  );
  const editorHistory = useMemo(
    () => ({
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
      undo: () => editor().undoEdit(),
      redo: () => editor().redoEdit(),
    }),
    [history, editor],
  );

  /** 新手引导：时间线读完、导出单没开时才自动开始 */
  const tour = useFinalTour({
    ready: !!episode && ready && !exportOpen,
    readOnly: readOnly || !!shared,
    episode: no,
  });

  if (!episode) {
    return (
      <div className="grid h-full place-items-center">
        <EmptyMark
          title={t("cut.empty")}
          hint={
            <Button variant="outline" className="mt-2 rounded-full" onClick={() => onGo("script")}>
              {t("cut.goScript")}
            </Button>
          }
        />
      </div>
    );
  }
  if (!ready) {
    const failed =
      blocked || (current && status === "failed") || (!shared && segmentStatus === "failed");
    if (!failed)
      return (
        <div className="grid h-full place-items-center" role="status">
          <div className="flex flex-col items-center gap-3 text-sm">
            <GenerationMotion media="video" phase="queued" />
            {t(current && status === "ready" ? "cut.loadingVideo" : "cut.loading")}
          </div>
        </div>
      );
    const previous = editor().key;
    const prevNo = previous?.startsWith(drama.id + ":")
      ? Number(previous.slice(drama.id.length + 1))
      : 0;
    return (
      <div className="grid h-full place-items-center px-3">
        <EmptyMark
          error
          title={t(
            blocked ? "cut.unsaved" : status === "failed" ? "cut.loadError" : "cut.loadMediaError",
          )}
          hint={
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {blocked && prevNo > 0 && (
                <Button
                  variant="outline"
                  className="rounded-full"
                  onClick={() => onGo("final", prevNo)}
                >
                  {t("cut.return", { no: prevNo })}
                </Button>
              )}
              <Button onClick={retryLoad} className="rounded-full">
                {t("cut.retry")}
              </Button>
            </div>
          }
        />
      </div>
    );
  }
  const final = episode.final;
  const fresh =
    !!final?.url &&
    (readOnly ||
      (save === "saved" && finalState(episode) === "fresh" && sameSpec(spec, episode.finalSpec)));
  const exportReason = readOnly
    ? final?.url
      ? null
      : t("export.noFile")
    : (composeReason({ timeline, segments, assets, invalid, save }) ??
      (jobConflictReason(jobs, "compose", [no]) ? t("cut.conflict") : null));

  /** 直接下载和下载失败重试都复用原文件，只有要重做成片时才提交合成。 */
  const exportNow = async () => {
    const signal = transfer.current?.signal;
    if (!signal || signal.aborted || busyExport.current || editor().key !== requestedKey) return;
    if (phase.kind === "failed" && phase.at === "downloading" && phase.url) {
      busyExport.current = true;
      return downloadFinal(phase.url, !!phase.direct);
    }
    if (readOnly || shared) {
      if (final?.url) {
        busyExport.current = true;
        return downloadFinal(final.url, true);
      }
      return;
    }
    busyExport.current = true;
    const wasSaved = editor().save === "saved";
    setPhase({ kind: "saving" });
    const saved = await editor().flush();
    if (signal.aborted || editor().key !== requestedKey) return;
    if (!saved) {
      busyExport.current = false;
      setPhase({ kind: "failed", at: "saving", message: t("export.saveError") });
      return;
    }
    if (wasSaved && fresh && final?.url) return downloadFinal(final.url, true);
    setPhase({ kind: "composing" });
    const next = await compose(no, spec);
    if (signal.aborted) return;
    if (!next) {
      busyExport.current = false;
      setPhase({ kind: "failed", at: "composing", message: t("export.submitError") });
      return;
    }
    setPhase({ kind: "composing", jobId: next.id, previousAssetId: final?.id });
  };
  const openExport = () => {
    if (phase.kind === "done") setPhase({ kind: "idle" });
    setExportOpen(true);
  };
  const exportLabel =
    phase.kind === "saving"
      ? t("export.sending")
      : phase.kind === "downloading"
        ? t("export.fetching")
        : phase.kind === "composing"
          ? progress === null
            ? t(job?.status === "running" ? "export.working" : "export.queued")
            : t("export.working") + " " + progress + "%"
          : null;

  return (
    <motion.div
      layout={!reduceMotion}
      layoutDependency={fullscreen}
      initial={false}
      transition={{
        layout: { duration: fullscreen ? DURATION.slow : DURATION.slowExit, ease: EASE_OUT },
      }}
      className={cn(
        "bg-background z-40 flex min-h-0 flex-col",
        // 两种布局共用剪辑台节点，退出时仍能盖在工作区顶栏和分集栏上
        fullscreen ? "fixed inset-0" : "relative h-full",
      )}
    >
      <FinalBar
        no={no}
        title={episode.title}
        save={save}
        sync={sync}
        segments={segments}
        exporting={exportLabel}
        failed={phase.kind === "failed"}
        exportReason={exportLabel ? null : exportReason}
        readOnly={readOnly || !!shared}
        onRetrySave={() => void editor().flush()}
        onLocate={(clipId) => setFocus((prev) => ({ clipId, nonce: (prev?.nonce ?? 0) + 1 }))}
        onAckSync={() => editor().ackSync()}
        onUndoSync={() => editor().undoSync()}
        onExport={openExport}
        fullscreen={fullscreen}
        onToggleFullscreen={toggleFullscreen}
        onTour={tour.start}
      />
      <div className="min-h-0 flex-1 px-2 pb-2 md:px-4 md:pb-4 xl:px-6">
        <TimelineEditor
          timeline={editorTimeline}
          onChange={(next) => editor().applyEditor(next)}
          history={editorHistory}
          host={host}
          readOnly={readOnly}
          ratio={drama.ratio}
          focus={focus}
          layoutId="drama-final"
        />
      </div>
      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        title={t("cut.episode", { no, title: episode.title })}
        readOnly={readOnly}
        finalAsset={final}
        blockedReason={exportReason}
        phase={phase}
        composeProgress={progress}
        queued={job?.status === "queued" || (phase.kind === "composing" && !phase.jobId)}
        summary={exportSummary}
        fileName={finalFileName(drama.title, no)}
        ratio={drama.ratio}
        fresh={fresh}
        spec={spec}
        onSpecChange={changeSpec}
        onStart={() => void exportNow()}
        onRetry={() => void exportNow()}
        onReset={() => setPhase({ kind: "idle" })}
        onRefresh={
          phase.kind === "composing" && phase.jobId && (!job || job.status === "succeeded")
            ? refresh
            : undefined
        }
        onDownload={() => phase.kind === "done" && void downloadFinal(phase.url, true)}
        onClose={() => setExportOpen(false)}
      />
    </motion.div>
  );
}
