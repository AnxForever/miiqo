import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { LibraryNameField } from "@/components/assets/folder-dialog";
import { Logo } from "@/components/brand/logo";
import { useDialogAction } from "@/hooks/use-dialog-action";
import { Check, Loader2 } from "lucide-react";

import type { AssetDto } from "@/api/asset/type";
import {
  addVirtualHumanImage,
  createVirtualHuman,
  VIRTUAL_HUMAN_MAX_IMAGES,
  VIRTUAL_HUMAN_NAME_MAX,
} from "@/api/virtual-human";
import type { FilingChannelOption, VirtualHumanDto } from "@/api/virtual-human/type";
import { AssetCover } from "@/components/assets/asset-card";
import { DialogSession } from "@/components/dialog-session";
import { Segmented } from "@/components/home/segmented";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { validateHumanName } from "@/utils/virtual-human/virtual-human";
import { defaultFilingName } from "@/utils/virtual-human/filing-batch";

import { currentFilingChannels, FilingChannelPicker } from "./filing-channel-picker";
import "./filing-motion.css";

/** 加入方式：新建一个真人，或加到已有真人下面 */

type EnrollMode = "new" | "existing";

/**
 * 把个人资产库里的一张图片加入真人库：新建真人（名称默认取文件名），或加到已有真人（图片满 5 张的不能选）。
 * 确认后立即提交方舟备案；业务错误（已在真人库、未配置等）由请求层弹出，弹窗保持打开。
 * @param asset 要加入的图片；null 是关着
 * @param humans 已有的真人，选「加到已有真人」时列出
 * @param onClose 关闭
 * @param onDone 加入成功，拿到新建或更新后的真人
 */
export function EnrollDialog({
  asset,
  humans,
  channels = [],
  onClose,
  onDone,
}: {
  asset: AssetDto | null;
  humans: VirtualHumanDto[];
  channels?: FilingChannelOption[];
  onClose: () => void;
  onDone: (human: VirtualHumanDto) => void;
}) {
  const open = asset !== null;
  const action = useDialogAction<"submit">(onClose);
  /** 关闭时 asset 变成 null，正文仍用上一次的图片撑到退出动画播完 */
  const [shown, setShown] = useState(asset);
  if (asset && asset !== shown) setShown(asset);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && action.close()}>
      <DialogContent
        variant="chrome"
        showCloseButton={!action.pending}
        className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-md"
      >
        <DialogSession open={open}>
          {shown && (
            <EnrollForm
              asset={shown}
              action={action}
              humans={humans}
              channels={channels}
              onClose={onClose}
              onDone={onDone}
            />
          )}
        </DialogSession>
      </DialogContent>
    </Dialog>
  );
}

function EnrollForm({
  action,
  asset,
  humans,
  channels = [],
  onClose,
  onDone,
}: {
  action: ReturnType<typeof useDialogAction<"submit">>;
  asset: AssetDto;
  humans: VirtualHumanDto[];
  channels?: FilingChannelOption[];
  onClose: () => void;
  onDone: (human: VirtualHumanDto) => void;
}) {
  const [pickedChannels, setSelectedChannels] = useState(() => channels.map(({ key }) => key));
  const selectedChannels = currentFilingChannels(channels, pickedChannels);
  const [mode, setMode] = useState<EnrollMode>("new");
  const [name, setName] = useState(() => defaultFilingName(asset.fileName));
  const [target, setTarget] = useState<string | null>(null);
  const { t } = useTranslation("editor");
  const saving = !!action.pending;
  const [failed, setFailed] = useState(false);
  const [touched, setTouched] = useState(false);
  const nameResult = validateHumanName(name);
  const canSubmit =
    (!channels.length || selectedChannels.length > 0) &&
    (mode === "new"
      ? nameResult.ok
      : humans.some((h) => h.id === target && h.images.length < VIRTUAL_HUMAN_MAX_IMAGES));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!canSubmit || saving) return;
    void action.run("submit", async () => {
      setFailed(false);
      try {
        const human =
          mode === "new" && nameResult.ok
            ? await createVirtualHuman(nameResult.name, asset.id, selectedChannels)
            : await addVirtualHumanImage(target as string, asset.id, selectedChannels);
        onDone(human);
        onClose();
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-4">
      <DialogHeader className="flex-row items-center gap-2 pr-8">
        <Logo size={38} animated={saving} className="motion-reduce:animate-none" />
        <DialogTitle>{t("filing.join")}</DialogTitle>
        <DialogDescription className="sr-only">{t("filing.joinHint")}</DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-3">
        <div
          className="mq-filing-photo bg-muted relative size-14 shrink-0 overflow-hidden rounded-lg"
          data-scanning={saving || undefined}
        >
          <AssetCover asset={asset} />
        </div>
        <span className="text-muted-foreground min-w-0 truncate text-sm">
          {asset.fileName ?? t("assetsUi.image")}
        </span>
      </div>

      {humans.length > 0 && (
        <Segmented<EnrollMode>
          label={t("filing.method")}
          className="max-w-full [&_[role=tab]]:h-10! [&_[role=tab]]:flex-1 [&_[role=tab]]:px-2"
          value={mode}
          onChange={(next) => {
            if (!saving) {
              setMode(next);
              setFailed(false);
            }
          }}
          options={[
            { value: "new", label: t("filing.newPerson") },
            { value: "existing", label: t("filing.existing") },
          ]}
        />
      )}

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-1">
        <FilingChannelPicker
          channels={channels}
          selected={selectedChannels}
          disabled={saving}
          onChange={(next) => {
            setFailed(false);
            setSelectedChannels(next);
          }}
        />
        {mode === "new" ? (
          <LibraryNameField
            autoFocus
            label={t("filing.person")}
            limit={VIRTUAL_HUMAN_NAME_MAX}
            disabled={saving}
            value={name}
            error={touched && !nameResult.ok ? nameResult.message : undefined}
            onChange={(next) => {
              setName(next);
              setFailed(false);
            }}
          />
        ) : (
          <ul aria-label={t("filing.personPick")} className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {humans.map((human) => {
              const full = human.images.length >= VIRTUAL_HUMAN_MAX_IMAGES;
              const cover = human.images[0]?.asset;
              const selected = target === human.id;
              return (
                <li key={human.id}>
                  <button
                    type="button"
                    disabled={full || saving}
                    aria-pressed={selected}
                    title={full ? t("filing.full", { count: VIRTUAL_HUMAN_MAX_IMAGES }) : undefined}
                    onClick={() => {
                      setFailed(false);
                      setTarget(human.id);
                    }}
                    className={cn(
                      "bg-muted relative block aspect-square w-full overflow-hidden rounded-xl ring-2 ring-transparent outline-none",
                      "focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-40",
                      selected && "ring-primary",
                    )}
                  >
                    {cover && <AssetCover asset={cover} />}
                    {selected && (
                      <span className="bg-primary text-primary-foreground absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full">
                        <Check className="size-3" />
                      </span>
                    )}
                    <span className="from-cover-scrim text-cover-foreground absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-linear-to-t to-transparent px-2 pt-5 pb-1.5 text-[11px]">
                      <span className="truncate">{human.name}</span>
                      <span className="tabular-nums">
                        {human.images.length}/{VIRTUAL_HUMAN_MAX_IMAGES}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {failed && (
        <p role="alert" className="text-destructive text-sm">
          {t("filing.submitFailed")}
        </p>
      )}
      <DialogFooter className="flex-row justify-end bg-transparent *:rounded-full max-sm:*:h-11">
        <Button type="button" variant="outline" onClick={action.close} disabled={saving}>
          {t("assetsUi.cancel")}
        </Button>
        <Button
          type="submit"
          disabled={
            saving || (!canSubmit && (touched || mode === "existing" || !selectedChannels.length))
          }
        >
          {saving && <Loader2 aria-hidden className="motion-safe:animate-spin" />}
          {t(saving ? "filing.submitPending" : "filing.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
