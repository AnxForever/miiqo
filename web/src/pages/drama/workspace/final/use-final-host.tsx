import i18n from "i18next";
import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";

import { getAsset, uploadAsset } from "@/api/asset";
import type { AssetDto } from "@/api/asset/type";
import { getCanvas } from "@/api/canvas";
import type { Segment, Timeline } from "@/api/drama/type";
import { mainTrack, updateClip } from "@/components/timeline-editor/model";
import type { EditorClip, TimelineEditorHost } from "@/components/timeline-editor/types";
import { UPLOAD_SIZE_LIMIT } from "@/constants/canvas";
import { useDramaTimelineStore } from "@/store/drama-timeline";
import { resolveClip, swapTake } from "@/utils/drama/timeline";
import { hostOf } from "@/utils/drama/timeline-host";

import {
  canvasTab,
  classifyFile,
  createDramaClip,
  importsTab,
  onTimelineRefs,
  segmentsTab,
  swapMenuItems,
  type CanvasMedia,
  type UploadItem,
} from "./host";
import { VersionPicker } from "./version-picker";

/** 读短剧画布上带素材的图片、视频、音频节点；null 表示还在读，读失败当作没有 */
function useCanvasMedia(canvasId: string, enabled: boolean): CanvasMedia[] | null {
  const [state, setState] = useState<{ canvasId: string; media: CanvasMedia[] } | null>(null);
  // 首次点开「画布素材」标签才读；失败静默（全局已提示或画布已删）
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    getCanvas(canvasId)
      .then((detail) => {
        if (!alive) return;
        const media: CanvasMedia[] = [];
        for (const node of detail.graph.nodes) {
          // 分组节点没有 kind，只要带素材的节点
          if (!node.data || !("kind" in node.data)) continue;
          const data = node.data;
          const kind = data.mediaType ?? data.kind;
          if (!data.assetId || !data.src || data.src.startsWith("blob:")) continue;
          if (kind !== "video" && kind !== "image" && kind !== "audio") continue;
          media.push({
            assetId: data.assetId,
            url: data.src,
            kind,
            label: data.label || data.fileName || "",
          });
        }
        setState({ canvasId, media });
      })
      .catch(() => alive && setState({ canvasId, media: [] }));
    return () => {
      alive = false;
    };
  }, [canvasId, enabled]);
  return state?.canvasId === canvasId ? state.media : null;
}

/** 本地导入：校验种类和大小、上传、成功后记进素材表和「已导入」 */
function useImports(session: RefObject<AbortController | null>) {
  const [uploads, setUploads] = useState<UploadItem[]>([]);

  const upload = useCallback(
    async (item: UploadItem) => {
      const signal = session.current?.signal;
      const { key, readOnly } = useDramaTimelineStore.getState();
      if (!signal || signal.aborted || !key || readOnly) return;
      const patch = (fn: (u: UploadItem) => UploadItem) =>
        setUploads((list) => list.map((u) => (u.key === item.key ? fn(u) : u)));
      patch((u) => ({ ...u, progress: 0, failed: false }));
      try {
        const asset = await uploadAsset(item.file, {
          signal,
          onProgress: (progress) => patch((u) => ({ ...u, progress })),
        });
        const store = useDramaTimelineStore.getState();
        if (signal.aborted || store.key !== key || store.readOnly) return;
        setUploads((list) => list.filter((u) => u.key !== item.key));
        store.addAssets([asset]);
        store.edit((t) => ({
          ...t,
          imports: [asset.id, ...t.imports.filter((id) => id !== asset.id)],
        }));
      } catch {
        if (!signal.aborted) patch((u) => ({ ...u, failed: true }));
      }
    },
    [session],
  );

  const importFiles = useCallback(
    (files: File[]) => {
      const picked: UploadItem[] = [];
      for (const file of files) {
        const kind = classifyFile(file);
        if (!kind) {
          toast.error(i18n.t("timeline:cut.invalid", { file: file.name }));
          continue;
        }
        if (file.size > UPLOAD_SIZE_LIMIT[kind]) {
          toast.error(
            i18n.t("timeline:cut.large", {
              file: file.name,
              limit: UPLOAD_SIZE_LIMIT[kind] / 1024 / 1024,
            }),
          );
          continue;
        }
        picked.push({
          key: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
          file,
          progress: 0,
          failed: false,
        });
      }
      if (picked.length === 0) return;
      setUploads((list) => [...picked, ...list]);
      picked.forEach((item) => void upload(item));
    },
    [upload],
  );

  const retry = useCallback(
    (key: string) => {
      const item = uploads.find((u) => u.key === key);
      if (item) void upload(item);
    },
    [uploads, upload],
  );

  return { uploads, importFiles, retry };
}

/** 换版本：改这一段的版本，提示是否还跟随片场的采用 */
function applySwap(clip: EditorClip, next: EditorClip): void {
  const store = useDramaTimelineStore.getState();
  store.applyEditor(updateClip({ tracks: store.timeline.tracks }, clip.id, () => next));
  toast.info(i18n.t(hostOf(next).pinned ? "timeline:cut.unfollow" : "timeline:cut.following"));
}

/**
 * 把短剧的数据（片段、画布素材、导入、时间线）接成通用编辑器要的宿主能力：
 * 素材面板的标签、素材解析、素材转片段、换版本、片场同步标记。
 */
export function useFinalHost(input: {
  canvasId: string;
  segments: readonly Segment[];
  timeline: Timeline;
  assets: ReadonlyMap<string, AssetDto>;
  invalid: ReadonlySet<string>;
  /** 被片场同步改过的主轨段 */
  syncIds: ReadonlySet<string>;
  /** 「已导入」里的素材（已按顺序） */
  imports: readonly AssetDto[];
  readOnly: boolean;
  onGoStudio: () => void;
}): TimelineEditorHost {
  const { canvasId, segments, timeline, assets, invalid, syncIds, imports, readOnly, onGoStudio } =
    input;
  const [canvasWanted, setCanvasWanted] = useState(false);
  const canvas = useCanvasMedia(canvasId, canvasWanted && !readOnly);
  const { t } = useTranslation("timeline");
  const session = useRef<AbortController | null>(null);
  useEffect(() => {
    if (readOnly) return;
    const controller = new AbortController();
    session.current = controller;
    return () => controller.abort();
  }, [readOnly, canvasId]);
  const { uploads, importFiles, retry } = useImports(session);

  const refs = useMemo(() => onTimelineRefs(timeline), [timeline]);
  const mainIds = useMemo(
    () => new Set(mainTrack({ tracks: timeline.tracks }).clips.map((clip) => clip.id)),
    [timeline.tracks],
  );
  /** 主轨上的片段段对应的片段；其他段（素材、附属轨、找不到）为 null */
  const segmentOf = useCallback(
    (clip: EditorClip): Segment | null => {
      const host = hostOf(clip);
      if (!mainIds.has(clip.id) || host.kind !== "segment") return null;
      return segments.find((item) => item.id === host.segmentId) ?? null;
    },
    [mainIds, segments],
  );

  return useMemo<TimelineEditorHost>(
    () => ({
      resolve: (clip) => resolveClip(clip, segments, assets, invalid),
      tabs: readOnly
        ? [segmentsTab(segments, refs)]
        : [
            segmentsTab(segments, refs),
            canvasTab(canvas, refs),
            importsTab(imports, uploads, refs),
          ],
      onTabSelect: (tabId) => {
        if (tabId === "canvas") setCanvasWanted(true);
      },
      createClip: async (payload) => {
        const signal = session.current?.signal;
        const { key } = useDramaTimelineStore.getState();
        if (readOnly || !signal || signal.aborted || !key) return null;
        const current = () => !signal.aborted && useDramaTimelineStore.getState().key === key;
        const next = await createDramaClip(payload, {
          segments,
          getAsset,
          addAssets: (list) => {
            if (current()) useDramaTimelineStore.getState().addAssets(list);
          },
          onReadFail: () => {
            if (current()) toast.error(t("cut.addFailed"));
          },
        });
        return current() ? next : null;
      },
      onImport: readOnly ? undefined : importFiles,
      onRetryImport: readOnly ? undefined : retry,
      clipMenu: (clip) => {
        const segment = segmentOf(clip);
        return segment ? swapMenuItems(clip, segment, (next) => applySwap(clip, next)) : [];
      },
      inspectorExtra: (clip) => {
        const segment = segmentOf(clip);
        return segment ? (
          <VersionPicker
            clip={clip}
            segment={segment}
            disabled={readOnly}
            onPick={(taskId) => applySwap(clip, swapTake(clip, segment, taskId))}
          />
        ) : null;
      },
      clipBadges: (clip) => ({
        pinned: mainIds.has(clip.id) && hostOf(clip).pinned,
        marked: syncIds.has(clip.id),
      }),
      // 片段上没有结构化的台词字段，「按台词生成字幕」暂不提供入口
      emptyAction: { label: t("cut.goStudio"), run: onGoStudio },
    }),
    [
      segments,
      assets,
      invalid,
      refs,
      canvas,
      imports,
      uploads,
      readOnly,
      importFiles,
      retry,
      segmentOf,
      mainIds,
      syncIds,
      onGoStudio,
      t,
    ],
  );
}
