import { useReactFlow, useStore } from "@xyflow/react";
import { ChevronLeft, ChevronRight, Film, Play, Scan } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  ChromeButton,
  ChromePill,
  ChromeTooltip,
  ChromeZone,
} from "@/components/canvas/chrome/chrome";
import { MediaPreview, VideoPoster } from "@/components/canvas/media-preview";
import { useCanvasEditorNodes } from "@/components/canvas-editor/editor-api";
import { DURATION } from "@/lib/motion";
import { collectPreviewItems, type PreviewItem } from "@/utils/canvas/preview-items";

import { useCanvasSession } from "./canvas-session";
import { ShotCompare } from "./shot-compare";

type ShotStripProps = {
  items: PreviewItem[];
  width: number;
  onLocate: (id: string) => boolean;
  onFit: () => void;
};

/** 与灯箱共用画布阅读顺序。翻页只挂载当前几张，长画布也不预取所有缩略图。 */
export function ShotStrip({ items, width, onLocate, onFit }: ShotStripProps) {
  const { t } = useTranslation("editor");
  const [expanded, setExpanded] = useState<boolean>();
  const [start, setStart] = useState(0);
  const [currentId, setCurrentId] = useState<string>();
  const images = useMemo(() => items.filter((item) => item.mediaType === "image"), [items]);
  const videos = useMemo(() => items.filter((item) => item.mediaType === "video"), [items]);
  if (!items.length || !width) return null;

  /** 宽屏给缩放、统计和米可兔各留一侧。侧栏挤窄画布后，移到它们上方。 */
  const compact = width < 860;
  const open = expanded ?? !compact;
  const available = compact ? width - 24 : width - 560;
  const controls = (width < 400 ? 166 : 238) + (videos.length > 1 ? 36 : 0);
  const perPage = Math.max(1, Math.min(5, Math.floor((available - controls) / 76)));
  const last = Math.floor((items.length - 1) / perPage) * perPage;
  const first = Math.min(Math.floor(start / perPage) * perPage, last);
  const page = items.slice(first, first + perPage);
  const title = t("shotStrip.title");

  return (
    <ChromeZone position="bottom-center" className={compact ? "bottom-19" : undefined}>
      <ChromePill data-slot="shot-strip" className="mq-shot-strip" data-open={open}>
        <ChromeButton aria-label={title} aria-expanded={open} onClick={() => setExpanded(!open)}>
          <Film aria-hidden />
          <span className="text-xs font-semibold">{title}</span>
          <span className="text-xs tabular-nums">{items.length}</span>
        </ChromeButton>
        {open && (
          <>
            {last > 0 && (
              <ChromeButton
                aria-label={t("shotStrip.previous")}
                disabled={first === 0}
                onClick={() => setStart(first - perPage)}
              >
                <ChevronLeft />
              </ChromeButton>
            )}
            <div className="flex shrink-0 items-center gap-1.5 px-1">
              {page.map((item, offset) => {
                const label = item.label || t("shotStrip.frame", { index: first + offset + 1 });
                return (
                  <ChromeTooltip key={item.id} label={label}>
                    <button
                      type="button"
                      data-shot={item.id}
                      aria-label={t("shotStrip.locate", { label })}
                      aria-current={item.id === currentId}
                      onClick={() => {
                        if (onLocate(item.id)) setCurrentId(item.id);
                      }}
                      className="mq-shot-thumb bg-card relative h-10 w-17 overflow-hidden rounded-lg"
                    >
                      {item.mediaType === "image" ? (
                        <MediaPreview src={item.src} mode="thumb" fit="cover" draggable={false} />
                      ) : (
                        <>
                          <VideoPoster src={item.src} iconClassName="size-4" />
                          <Play
                            aria-hidden
                            className="bg-stage/70 text-on-stage absolute right-1 bottom-1 size-4 rounded-full fill-current p-0.5"
                          />
                        </>
                      )}
                    </button>
                  </ChromeTooltip>
                );
              })}
            </div>
            {last > 0 && (
              <ChromeButton
                aria-label={t("shotStrip.next")}
                disabled={first === last}
                onClick={() => setStart(first + perPage)}
              >
                <ChevronRight />
              </ChromeButton>
            )}
            <ShotCompare images={images} currentId={currentId} />
            <ShotCompare images={videos} currentId={currentId} />
            <ChromeTooltip label={t("actions.zoomFit")} shortcut="⇧1">
              <ChromeButton
                aria-label={t("actions.zoomFit")}
                onClick={() => {
                  onFit();
                  setCurrentId(undefined);
                }}
              >
                <Scan />
              </ChromeButton>
            </ChromeTooltip>
          </>
        )}
      </ChromePill>
    </ChromeZone>
  );
}

/** 定位只移动本机视口，保留原选区和提示词编辑状态。 */
export function CanvasShotStrip({ locate }: { locate: (id: string) => boolean }) {
  const nodes = useCanvasEditorNodes();
  const { presence } = useCanvasSession();
  const { fitView } = useReactFlow();
  const width = useStore((state) => state.width);
  const reduce = useReducedMotion();
  const items = useMemo(() => collectPreviewItems(nodes), [nodes]);
  return (
    <ShotStrip
      items={items}
      width={width}
      onLocate={(id) => {
        presence?.stopFollowing();
        return locate(id);
      }}
      onFit={() => {
        presence?.stopFollowing();
        void fitView({
          padding: 0.2,
          includeHiddenNodes: true,
          duration: reduce ? 0 : DURATION.slow * 1000,
        });
      }}
    />
  );
}
