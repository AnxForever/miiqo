import { Columns2, ChevronsLeftRight } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ChromeButton, ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { MediaPreview } from "@/components/canvas/media-preview";
import { OptionSelect } from "@/components/option-select";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { PreviewItem } from "@/utils/canvas/preview-items";

/** 打开时以刚定位的画面为左图。已删除的素材随节点快照自然退出可选项。 */
export function ShotCompare({ images, currentId }: { images: PreviewItem[]; currentId?: string }) {
  const { t } = useTranslation("editor");
  const title = t("shotStrip.compare");
  if (images.length < 2) return null;

  return (
    <Dialog>
      <ChromeTooltip label={title}>
        <DialogTrigger render={<ChromeButton aria-label={title} />}>
          <Columns2 />
        </DialogTrigger>
      </ChromeTooltip>
      <DialogContent variant="chrome" className="w-[min(94vw,66rem)] gap-3 sm:max-w-none">
        <DialogTitle>{title}</DialogTitle>
        <CompareFrames images={images} currentId={currentId} />
      </DialogContent>
    </Dialog>
  );
}

/** 对齐两图的显示区域，用裁切露出右图，保留各自的原始画幅。 */
function CompareFrames({ images, currentId }: { images: PreviewItem[]; currentId?: string }) {
  const { t } = useTranslation("editor");
  const [leftId, setLeftId] = useState(currentId);
  const [rightId, setRightId] = useState<string>();
  const [position, setPosition] = useState(50);
  const left = images.find((item) => item.id === leftId) ?? images[0]!;
  const right =
    images.find((item) => item.id === rightId && item.id !== left.id) ??
    images.find((item) => item.id !== left.id)!;
  const options = images.map((image, i) => ({
    value: image.id,
    label: image.label || t("shotStrip.frame", { index: i + 1 }),
  }));
  const picker = (item: PreviewItem, opposite: PreviewItem, side: "left" | "right") => (
    <OptionSelect
      aria-label={t(`shotStrip.${side}`)}
      value={item.id}
      onValueChange={(id) => {
        const otherId = id === opposite.id ? item.id : opposite.id;
        setLeftId(side === "left" ? id : otherId);
        setRightId(side === "right" ? id : otherId);
      }}
      options={options}
    />
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {picker(left, right, "left")}
        {picker(right, left, "right")}
      </div>
      <div className="bg-stage relative aspect-video max-h-[calc(100dvh-10rem)] w-full overflow-hidden rounded-xl has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-node-ring">
        <MediaPreview mode="full" src={right.src} alt={right.label} draggable={false} />
        <div
          data-slot="wipe"
          className="bg-stage absolute inset-0"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <MediaPreview mode="full" src={left.src} alt={left.label} draggable={false} />
        </div>
        <div
          aria-hidden
          className="bg-on-stage pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 shadow-sm"
          style={{ left: `${position}%` }}
        >
          <span className="bg-chrome text-foreground absolute top-1/2 left-1/2 grid size-9 -translate-1/2 place-items-center rounded-full shadow-lg">
            <ChevronsLeftRight className="size-5" />
          </span>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          aria-label={t("shotStrip.divider")}
          value={position}
          onChange={(e) => setPosition(e.target.valueAsNumber)}
          className="absolute inset-0 size-full cursor-ew-resize touch-none appearance-none opacity-0 [&::-webkit-slider-thumb]:size-px [&::-webkit-slider-thumb]:appearance-none [&::-moz-range-thumb]:size-px"
        />
      </div>
    </>
  );
}
