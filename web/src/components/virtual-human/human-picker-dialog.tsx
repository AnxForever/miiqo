import { useTranslation } from "react-i18next";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";

import type { AssetDto } from "@/api/asset/type";
import type { VirtualHumanDto } from "@/api/virtual-human/type";
import { AssetCover } from "@/components/assets/asset-card";
import { DialogSession } from "@/components/dialog-session";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useVirtualHumans } from "@/hooks/use-virtual-humans";
import { cn } from "@/lib/utils";
import { readyImages, filingLabel } from "@/utils/virtual-human/virtual-human";

import { Logo } from "@/components/brand/logo";

/**
 * 从真人库引入：只有备案可用的真人能选（备案中、失败的置灰并标出状态），确认后交出它可用的图片（按顺序，第一张是封面）。
 * 真人只能在个人资产库里加入和移除，这里只引用。
 * @param open 是否打开
 * @param onOpenChange 打开状态变化
 * @param onConfirm 确认：拿到选中真人的可用图片
 */
export function HumanPickerDialog({
  open,
  onOpenChange,
  onConfirm,
  channel,
  pickImage = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (images: AssetDto[], human: VirtualHumanDto) => void;
  channel?: string;
  pickImage?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        variant="chrome"
        className="flex max-h-[min(88svh,40rem)] flex-col sm:max-w-lg"
      >
        <DialogSession open={open}>
          <PickerBody
            channel={channel}
            pickImage={pickImage}
            onClose={() => onOpenChange(false)}
            onConfirm={(images, human) => {
              onConfirm(images, human);
              onOpenChange(false);
            }}
          />
        </DialogSession>
      </DialogContent>
    </Dialog>
  );
}

function PickerBody({
  onClose,
  onConfirm,
  channel,
  pickImage,
}: {
  onClose: () => void;
  onConfirm: (images: AssetDto[], human: VirtualHumanDto) => void;
  channel?: string;
  pickImage: boolean;
}) {
  const { t } = useTranslation("editor");
  const { humans, loading, error, reload } = useVirtualHumans(true);
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedImage, setPickedImage] = useState<string | null>(null);
  const list = humans ?? [];
  const chosen = list.find((h) => h.id === picked) ?? null;
  const images = chosen ? readyImages(chosen, channel).flatMap(({ asset }) => asset ?? []) : [];
  const chosenImage = images.length === 1 ? images[0] : images.find(({ id }) => id === pickedImage);

  const confirm = () => {
    if (!chosen) return;
    if (pickImage && chosenImage) onConfirm([chosenImage], chosen);
    if (!pickImage && images.length > 0) onConfirm(images, chosen);
  };

  return (
    <>
      <DialogHeader className="flex-row items-center gap-3 pr-8">
        <Logo size={36} />
        <DialogTitle>{t("filing.pickTitle")}</DialogTitle>
        <DialogDescription className="sr-only">
          {pickImage ? t("filing.pickSingle") : t("filing.pickPerson")}
        </DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 overflow-y-auto p-0.5 [scrollbar-width:thin]">
        {loading ? (
          <div className="text-muted-foreground grid h-40 place-items-center">
            <Loader2
              className="size-5 motion-safe:animate-spin"
              aria-label={t("assetsUi.loading")}
            />
          </div>
        ) : error ? (
          <div className="grid h-40 place-items-center">
            <Button variant="outline" size="sm" onClick={reload}>
              {t("assetsUi.retry")}
            </Button>
          </div>
        ) : list.length === 0 ? (
          <p className="text-muted-foreground grid h-40 place-items-center text-sm">
            {t("filing.peopleEmpty")}
          </p>
        ) : (
          <ul
            aria-label={t("filing.people")}
            className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3"
          >
            {list.map((human) => {
              const ready = readyImages(human, channel);
              const usable = ready.length > 0;
              const selected = picked === human.id && usable;
              const cover = ready[0]?.asset ?? human.images[0]?.asset;
              return (
                <li className="min-w-0" key={human.id}>
                  <button
                    type="button"
                    disabled={!usable}
                    aria-pressed={selected}
                    onClick={() => {
                      if (selected) return;
                      setPicked(human.id);
                      setPickedImage(null);
                    }}
                    className={cn(
                      "focus-visible:ring-ring/70 hover:enabled:bg-chrome-hover w-full rounded-xl text-left outline-none focus-visible:ring-2 disabled:cursor-not-allowed motion-safe:transition-colors",
                      selected && "bg-beam/10 ring-beam ring-2",
                    )}
                  >
                    <span
                      className={cn(
                        "bg-chrome-hover relative block aspect-[4/5] w-full overflow-hidden rounded-xl",
                        !usable && "opacity-60",
                      )}
                    >
                      {cover && <AssetCover asset={cover} />}
                      {selected && (
                        <span
                          aria-hidden
                          className="bg-primary text-primary-foreground absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full motion-safe:animate-in motion-safe:zoom-in-75 motion-safe:duration-150"
                        >
                          <Check className="size-3.5" />
                        </span>
                      )}
                    </span>
                    <span className="grid min-w-0 gap-0.5 px-1.5 py-2">
                      <span title={human.name} className="truncate text-sm font-medium">
                        {human.name}
                      </span>
                      <span className="text-muted-foreground text-xs leading-4 wrap-anywhere tabular-nums">
                        {usable ? (
                          t("filing.pickCount", { count: ready.length })
                        ) : (
                          <Unavailable human={human} channel={channel} />
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {pickImage && chosen && images.length > 1 && (
        <div
          data-slot="filed-images"
          className="border-chrome-border grid shrink-0 gap-2 border-t pt-3 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
        >
          <p className="truncate text-sm font-medium">
            {t("filing.filedImages", { name: chosen.name })}
          </p>
          <ul
            aria-label={t("filing.filedImages", { name: chosen.name })}
            className="grid grid-cols-5 gap-2 p-0.5"
          >
            {images.map((asset, index) => (
              <li key={asset.id}>
                <button
                  type="button"
                  aria-label={asset.fileName || t("filing.image", { id: index + 1 })}
                  aria-pressed={asset.id === pickedImage}
                  onClick={() => setPickedImage(asset.id)}
                  className={cn(
                    "bg-muted focus-visible:ring-ring relative block aspect-square w-full overflow-hidden rounded-lg ring-2 outline-none",
                    asset.id === pickedImage ? "ring-beam" : "ring-transparent",
                  )}
                >
                  <AssetCover asset={asset} />
                  {asset.id === pickedImage && (
                    <Check
                      aria-hidden
                      className="bg-primary text-primary-foreground absolute top-1 right-1 size-4 rounded-full p-0.5"
                    />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <DialogFooter className="flex-row justify-end bg-transparent *:rounded-full max-sm:*:h-11">
        <Button variant="outline" onClick={onClose}>
          {t("assetsUi.cancel")}
        </Button>
        <Button disabled={pickImage ? !chosenImage : images.length === 0} onClick={confirm}>
          {t(pickImage ? "filing.useImage" : "filing.usePerson")}
        </Button>
      </DialogFooter>
    </>
  );
}

/** 展示目标渠道的实际结果，避免其它渠道可用时误导选图。 */
function Unavailable({ human, channel }: { human: VirtualHumanDto; channel?: string }) {
  const { t } = useTranslation("editor");
  if (!channel)
    return human.status === "active" ? t("filing.unavailableImage") : filingLabel(human.status);
  const entries = human.images.flatMap(
    (image) => image.filings?.filter((item) => item.channel === channel) ?? [],
  );
  const blocked = entries.find((item) => item.status === "pending") ?? entries[0];
  if (!blocked) return t("filing.unfiled");
  return blocked.status === "active" ? t("filing.unavailableImage") : filingLabel(blocked.status);
}
