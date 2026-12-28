import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDialogAction } from "@/hooks/use-dialog-action";
import { WritingLight } from "@/components/miiqo/writing-light";
import { Ellipsis, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { AssetDto } from "@/api/asset/type";
import type { FilingBatch } from "@/api/virtual-human/filing-batch";
import {
  addVirtualHumanImage,
  listVirtualHumanRefs,
  refreshFilingImage,
  removeVirtualHuman,
  removeVirtualHumanImage,
  renameVirtualHuman,
  replaceFailedFilingImage,
  retryVirtualHumanImage,
  setVirtualHumanCover,
  VIRTUAL_HUMAN_MAX_IMAGES,
} from "@/api/virtual-human";
import type {
  FilingChannelOption,
  VirtualHumanDto,
  VirtualHumanImageDto,
  VirtualHumanRefDto,
} from "@/api/virtual-human/type";
import { AssetCover } from "@/components/assets/asset-card";
import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { DialogSession } from "@/components/dialog-session";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { humanOfAsset, validateHumanName } from "@/utils/virtual-human/virtual-human";

import { filingChannelLabel } from "./filing-channel-picker";
import { FilingStatus } from "./filing-status";
import { FilingBatchDialog } from "./filing-batch-dialog";

/** 待确认的移除：整个真人，或其中一张图片 */
type RemoveTarget = { kind: "human" } | { kind: "image"; image: VirtualHumanImageDto };

/**
 * 真人详情：改名、看每张图片的备案状态和失败原因、重新提交、设封面、从资产库加图、移除图片 / 真人。
 * 打开时查一次引用：被角色卡用着的图片不能移除，真人有任一图片被用着也不能移除，确认框里列出是哪些角色卡。
 * 移除会删除方舟侧的素材（不可恢复），个人资产库里的原图不动。
 * @param human 当前真人（取自列表，轮询结果会实时反映进来）；null 是关着
 * @param humans 全部真人，加图时用来标出已在真人库的图片
 * @param filingReady 虚拟人像库是否已配置；没配置时不能加图、不能重新提交
 * @param onClose 关闭
 * @param onChange 真人有变化（改名、加图、设封面、重新提交）
 * @param onRemoved 真人已被移除
 */
export function HumanDetailDialog({
  human,
  humans,
  filingReady,
  channels = [],
  onClose,
  onChange,
  onRemoved,
  onBatchAccepted,
  onBatch,
  replaceImageId,
  onImageReplaced,
  focusImageId,
}: {
  human: VirtualHumanDto | null;
  humans: VirtualHumanDto[];
  filingReady: boolean;
  channels?: FilingChannelOption[];
  onClose: () => void;
  onChange: (human: VirtualHumanDto) => void;
  onRemoved: (id: string) => void;
  onBatchAccepted?: () => void;
  onBatch?: (batch: FilingBatch) => void;
  replaceImageId?: string;
  onImageReplaced?: (previous: AssetDto, next: AssetDto) => void;
  focusImageId?: string;
}) {
  const open = human !== null;
  const action = useDialogAction<string>(onClose);
  /** 关闭时 human 变成 null，正文仍用上一次的数据撑到退出动画播完 */
  const [shown, setShown] = useState(human);
  if (human && human !== shown) setShown(human);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && action.close()}>
      <DialogContent
        variant="chrome"
        showCloseButton={!action.pending}
        className="flex max-h-[min(92dvh,46rem)] flex-col gap-0 p-0 sm:max-w-2xl"
      >
        <DialogSession open={open}>
          {shown && (
            <HumanDetail
              key={shown.id}
              action={action}
              human={shown}
              humans={humans}
              filingReady={filingReady}
              channels={channels}
              onClose={onClose}
              onChange={onChange}
              onRemoved={onRemoved}
              onBatchAccepted={onBatchAccepted}
              onBatch={onBatch}
              replaceImageId={replaceImageId}
              onImageReplaced={onImageReplaced}
              focusImageId={focusImageId}
            />
          )}
        </DialogSession>
      </DialogContent>
    </Dialog>
  );
}

function HumanDetail({
  action,
  human,
  humans,
  filingReady,
  channels = [],
  onClose,
  onChange,
  onRemoved,
  onBatchAccepted,
  onBatch,
  replaceImageId,
  onImageReplaced,
  focusImageId,
}: {
  action: ReturnType<typeof useDialogAction<string>>;
  human: VirtualHumanDto;
  humans: VirtualHumanDto[];
  filingReady: boolean;
  channels?: FilingChannelOption[];
  onClose: () => void;
  onChange: (human: VirtualHumanDto) => void;
  onRemoved: (id: string) => void;
  onBatchAccepted?: () => void;
  onBatch?: (batch: FilingBatch) => void;
  replaceImageId?: string;
  onImageReplaced?: (previous: AssetDto, next: AssetDto) => void;
  focusImageId?: string;
}) {
  const [refs, setRefs] = useState<VirtualHumanRefDto[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(replaceImageId ?? null);
  const [batchAssets, setBatchAssets] = useState<AssetDto[] | null>(null);
  const [removing, setRemoving] = useState<RemoveTarget | null>(null);
  const { t } = useTranslation("editor");
  const busy = action.pending;
  const visibleImages = focusImageId
    ? human.images.filter(({ id }) => id === focusImageId)
    : human.images;

  /** 每次打开查一次引用；查不到（请求层已弹提示）按空处理，移除时后端还会再拦一次 */
  useEffect(() => {
    let active = true;
    listVirtualHumanRefs(human.id)
      .then((list) => active && setRefs(list))
      .catch(() => active && setRefs([]));
    return () => {
      active = false;
    };
  }, [human.id]);

  const refsOf = (imageId: string) => (refs ?? []).filter((r) => r.imageId === imageId);
  const owner = useMemo(() => humanOfAsset(humans), [humans]);

  /** 只有触发操作的图片和渠道显示等待反馈。 */
  const run = (key: string, submit: () => Promise<VirtualHumanDto>) =>
    action.run(key, async () => {
      try {
        onChange(await submit());
      } catch {
        // 由请求层显示具体原因。
      }
    });

  const addImage = (assets: AssetDto[]) => {
    if (assets.length > 1 && onBatch) {
      setPicking(false);
      setBatchAssets(assets);
      return;
    }
    const asset = assets[0];
    if (asset) void run("add", () => addVirtualHumanImage(human.id, asset.id));
  };

  const confirmRemove = async () => {
    const target = removing;
    if (!target) return;
    setRemoving(null);
    await action.run("remove", async () => {
      try {
        if (target.kind === "human") {
          await removeVirtualHuman(human.id);
          onRemoved(human.id);
          onClose();
          toast.success(t("filing.removedPerson", { name: human.name }));
          return;
        }
        await removeVirtualHumanImage(target.image.id);
        onChange({ ...human, images: human.images.filter((img) => img.id !== target.image.id) });
      } catch {
        // 提示由请求层统一弹（含被角色卡使用的 409）
      }
    });
  };

  const canAdd = filingReady && human.images.length < VIRTUAL_HUMAN_MAX_IMAGES;

  return (
    <>
      <div className="flex items-center gap-3 px-4 pt-5 pr-14 pb-4 sm:pl-6">
        <DialogTitle className="sr-only">{human.name}</DialogTitle>
        <DialogDescription className="sr-only">{t("filing.imagesStatus")}</DialogDescription>
        <NameField human={human} onChange={onChange} action={action} />
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {t("filing.countLabel", { used: human.images.length, limit: VIRTUAL_HUMAN_MAX_IMAGES })}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 sm:px-6">
        <ul className="grid grid-cols-2 items-stretch gap-3 sm:grid-cols-3">
          {visibleImages.map((image) => (
            <ImageTile
              key={image.id}
              image={image}
              cover={human.images[0]?.id === image.id}
              usedBy={refsOf(image.id).length}
              busy={busy}
              filingReady={filingReady}
              channels={channels}
              roleFiling={!!focusImageId}
              onRetry={(channel) =>
                void run(`retry-${image.id}-${channel ?? ""}`, () =>
                  retryVirtualHumanImage(image.id, channel),
                )
              }
              onReplace={() => setReplacing(image.id)}
              onRefresh={(channel) =>
                void run(`refresh-${image.id}-${channel ?? ""}`, () =>
                  refreshFilingImage(image.id, channel),
                )
              }
              onCover={() =>
                void run(`cover-${image.id}`, () => setVirtualHumanCover(human.id, image.id))
              }
              onRemove={() => setRemoving({ kind: "image", image })}
            />
          ))}
          {canAdd && !focusImageId && (
            <li className="flex">
              <button
                type="button"
                onClick={() => setPicking(true)}
                disabled={busy !== null}
                className="text-muted-foreground hover:bg-chrome-hover ring-chrome-border focus-visible:ring-ring/60 grid min-h-40 w-full flex-1 place-items-center rounded-xl ring-1 ring-dashed outline-none focus-visible:ring-2"
              >
                <span className="flex flex-col items-center gap-1.5 text-xs">
                  {busy === "add" ? (
                    <Loader2 className="size-4 motion-safe:animate-spin" />
                  ) : (
                    <ImagePlus className="size-4" />
                  )}
                  {t("filing.addImage")}
                </span>
              </button>
            </li>
          )}
        </ul>
      </div>

      <div className="flex items-center gap-2 border-t px-4 py-4 sm:px-6 [&_button]:rounded-full max-sm:[&_button]:h-11">
        <Button
          variant="ghost"
          className="text-destructive hover:text-destructive"
          disabled={busy !== null || refs === null}
          onClick={() => setRemoving({ kind: "human" })}
        >
          <Trash2 />
          {t("filing.removePerson")}
        </Button>
        <Button className="ml-auto" disabled={busy !== null} onClick={action.close}>
          {t("filing.done")}
        </Button>
      </div>

      <AssetPickerDialog
        open={picking}
        onOpenChange={setPicking}
        kind="image"
        limit={onBatch ? Math.max(1, VIRTUAL_HUMAN_MAX_IMAGES - human.images.length) : 1}
        title={t("filing.choose")}
        confirmLabel={t("filing.addImage")}
        reasonOf={(asset) => (owner.has(asset.id) ? t("filing.enrolled") : null)}
        onConfirm={addImage}
      />
      <AssetPickerDialog
        open={filingReady && replacing !== null}
        onOpenChange={(next) => !next && setReplacing(null)}
        kind="image"
        limit={1}
        title={t("filing.chooseReplacement")}
        confirmLabel={t("filing.replaceSubmit")}
        reasonOf={(asset) => (owner.has(asset.id) ? t("filing.enrolled") : null)}
        onConfirm={(assets) => {
          const asset = assets[0];
          if (asset && replacing) {
            const previous = human.images.find(({ id }) => id === replacing)?.asset;
            void run(`replace-${replacing}`, async () => {
              const updated = await replaceFailedFilingImage(replacing, asset.id);
              if (previous) onImageReplaced?.(previous, asset);
              return updated;
            });
          }
          setReplacing(null);
        }}
      />
      {onBatch && (
        <FilingBatchDialog
          assets={batchAssets}
          humans={humans}
          fixedHuman={human}
          channels={channels}
          onClose={() => setBatchAssets(null)}
          onAccepted={onBatchAccepted}
          onDone={(batch) => {
            setBatchAssets(null);
            onBatch(batch);
          }}
        />
      )}

      <RemoveConfirm
        human={human}
        target={removing}
        refs={refs ?? []}
        onCancel={() => setRemoving(null)}
        onConfirm={() => void confirmRemove()}
      />
    </>
  );
}

/** 名称：直接在标题位置改，回车或失焦保存；不合法时恢复原名 */
function NameField({
  action,
  human,
  onChange,
}: {
  action: ReturnType<typeof useDialogAction<string>>;
  human: VirtualHumanDto;
  onChange: (human: VirtualHumanDto) => void;
}) {
  const { t } = useTranslation("editor");
  const [value, setValue] = useState(human.name);
  const save = async () => {
    const result = validateHumanName(value);
    if (!result.ok) {
      toast.error(result.message);
      setValue(human.name);
      return;
    }
    if (result.name === human.name) {
      setValue(result.name);
      return;
    }
    await action.run("rename", async () => {
      try {
        const updated = await renameVirtualHuman(human.id, result.name);
        setValue(updated.name);
        onChange(updated);
      } catch {
        setValue(human.name);
      }
    });
  };
  return (
    <div className="relative min-w-0 max-w-64 flex-1">
      <Input
        value={value}
        aria-label={t("filing.person")}
        disabled={action.pending !== null}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => void save()}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape" && value !== human.name) {
            event.stopPropagation();
            event.preventDefault();
            setValue(human.name);
          }
        }}
        className="bg-chrome-hover border-chrome-border h-10 rounded-full text-base font-semibold"
      />
      <WritingLight />
      {action.pending === "rename" && (
        <Loader2 className="absolute top-3 right-3 size-4 motion-safe:animate-spin" aria-hidden />
      )}
    </div>
  );
}

/**
 * 一张图片：封面（角标放图片整体状态）→ 渠道行 → 主操作 → 右下角「更多」菜单。
 * 单渠道时渠道行只写渠道名，状态只在角标说一次；多渠道时每个渠道行带自己的状态。
 * 次要操作（复制诊断、换图、设封面、移除）都收进菜单，卡片结构固定、同一行等高。
 */
function ImageTile({
  image,
  cover,
  usedBy,
  busy,
  filingReady,
  channels,
  onRetry,
  onReplace,
  onRefresh,
  onCover,
  onRemove,
  roleFiling,
}: {
  image: VirtualHumanImageDto;
  cover: boolean;
  usedBy: number;
  busy: string | null;
  filingReady: boolean;
  channels: FilingChannelOption[];
  onRetry: (channel?: string) => void;
  onReplace: () => void;
  onRefresh: (channel?: string) => void;
  onCover: () => void;
  onRemove: () => void;
  roleFiling: boolean;
}) {
  const { t } = useTranslation("editor");
  const filings = image.filings ?? [];
  const hasFilings = filings.length > 0;
  const multi = filings.length > 1;
  const canReplace =
    image.status === "failed" &&
    filings.length <= 1 &&
    (!roleFiling || !filings.some(({ canRetry }) => canRetry));
  const canRefresh = image.canRefresh ?? (image.phase === "confirmation_pending" && !image.nextAt);
  const diagnostic = image.diagnostic;
  const canCopy =
    diagnostic && (diagnostic.code || diagnostic.request_id || diagnostic.reference_id);
  const copyDiagnostic = async (diagnostic: VirtualHumanImageDto["diagnostic"]) => {
    if (!diagnostic) return;
    const text = [
      diagnostic.message,
      diagnostic.code && t("filing.errorCode", { value: diagnostic.code }),
      diagnostic.request_id && `RequestId ${diagnostic.request_id}`,
      diagnostic.reference_id && t("filing.refLabel", { value: diagnostic.reference_id }),
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("filing.copiedDiagnostic"));
    } catch {
      toast.error(t("filing.manualCopy"));
    }
  };
  /** 菜单里的复制项：有渠道记录按渠道取，旧数据取图片自身的诊断；多渠道时带上渠道名区分 */
  const copyItems = hasFilings
    ? filings.flatMap((filing) =>
        filing.diagnostic
          ? [
              {
                label: multi
                  ? `${t("filing.copyDiagnostic")} · ${filingChannelLabel(filing.site, filing.channel)}`
                  : t("filing.copyDiagnostic"),
                diagnostic: filing.diagnostic,
              },
            ]
          : [],
      )
    : canCopy
      ? [{ label: t("filing.copyDiagnostic"), diagnostic }]
      : [];
  const removeLocked = [image, ...filings].some(
    ({ status, phase }) => status === "pending" && !!phase,
  );
  return (
    <li
      data-slot="human-image-card"
      className="bg-chrome ring-chrome-border flex min-w-0 flex-col overflow-hidden rounded-2xl ring-1"
    >
      <div className="bg-muted relative aspect-square">
        {image.asset && <AssetCover asset={image.asset} />}
        {cover && (
          <span className="bg-cover-scrim text-cover-foreground absolute top-2 left-2 rounded-full max-sm:top-auto max-sm:bottom-2 px-2 py-0.5 text-[11px]">
            {t("filing.cover")}
          </span>
        )}
        <FilingStatus
          status={image.status}
          phase={image.phase}
          cover
          className="absolute top-2 right-2"
        />
      </div>
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 px-3 pt-3 max-sm:px-2">
        {!hasFilings && (diagnostic?.message || image.error) && (
          <p
            className={cn(
              "line-clamp-3 text-xs break-words",
              image.status === "failed" ? "text-destructive" : "text-muted-foreground",
            )}
            title={diagnostic?.message || image.error}
          >
            {diagnostic?.message || image.error}
          </p>
        )}
        {filings.map((filing) => {
          const target = channels.find(({ key }) => key === filing.channel);
          const label = filingChannelLabel(filing.site || target?.site || "", filing.channel);
          const message = filing.diagnostic?.message || filing.error;
          const canRetry = filing.status === "failed" && target && (!roleFiling || filing.canRetry);
          return (
            <div key={filing.channel} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
                <span className="text-muted-foreground truncate text-xs" title={label}>
                  {label}
                </span>
                {multi && <FilingStatus status={filing.status} phase={filing.phase} />}
              </div>
              {message && (
                <p
                  className={cn(
                    "line-clamp-3 text-xs break-words",
                    filing.status === "failed" ? "text-destructive" : "text-muted-foreground",
                  )}
                  title={message}
                >
                  {message}
                </p>
              )}
              {(canRetry || filing.canRefresh) && (
                <div className="flex flex-wrap gap-1.5">
                  {canRetry && (
                    <Button
                      size="xs"
                      variant="secondary"
                      className="rounded-full"
                      disabled={busy !== null}
                      aria-busy={busy === `retry-${image.id}-${filing.channel}`}
                      onClick={() => onRetry(filing.channel)}
                    >
                      {busy === `retry-${image.id}-${filing.channel}` && (
                        <Loader2 aria-hidden className="motion-safe:animate-spin" />
                      )}
                      {t("filing.resubmit")}
                    </Button>
                  )}
                  {filing.canRefresh && (
                    <Button
                      size="xs"
                      variant="secondary"
                      className="rounded-full"
                      disabled={busy !== null}
                      aria-busy={busy === `refresh-${image.id}-${filing.channel}`}
                      onClick={() => onRefresh(filing.channel)}
                    >
                      {busy === `refresh-${image.id}-${filing.channel}` && (
                        <Loader2 aria-hidden className="motion-safe:animate-spin" />
                      )}
                      {t("filing.recheck")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {channels
          .filter(({ key }) => !filings.some(({ channel }) => channel === key))
          .map(({ key, site }) => (
            <div key={key} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
              <span className="text-muted-foreground truncate text-xs">
                {filingChannelLabel(site, key)} · {t("filing.notSent")}
              </span>
              <Button
                size="xs"
                variant="secondary"
                className="w-fit rounded-full"
                disabled={busy !== null}
                onClick={() => onRetry(key)}
              >
                {busy === `retry-${image.id}-${key}` && (
                  <Loader2 aria-hidden className="motion-safe:animate-spin" />
                )}
                {t("filing.send")}
              </Button>
            </div>
          ))}
        {!hasFilings && (canRefresh || image.status === "failed") && (
          <div className="flex flex-wrap gap-1.5">
            {canRefresh && (
              <Button
                size="xs"
                variant="secondary"
                className="rounded-full"
                disabled={busy !== null}
                onClick={() => onRefresh()}
              >
                {busy === `refresh-${image.id}-` && (
                  <Loader2 aria-hidden className="motion-safe:animate-spin" />
                )}
                {t("filing.recheck")}
              </Button>
            )}
            {image.status === "failed" && (
              <Button
                size="xs"
                variant="secondary"
                className="rounded-full"
                disabled={!filingReady || busy !== null}
                title={filingReady ? undefined : t("filing.missingConfig")}
                onClick={() => onRetry()}
              >
                {busy === `retry-${image.id}-` && (
                  <Loader2 aria-hidden className="motion-safe:animate-spin" />
                )}
                {t("filing.resubmit")}
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="flex min-h-11 items-center justify-between gap-2 py-1 pr-1.5 pl-3">
        <span className="text-muted-foreground truncate text-[11px]">
          {usedBy > 0 && t("filing.usedBy", { count: usedBy })}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                size="icon-sm"
                variant="ghost"
                className="text-muted-foreground shrink-0 rounded-full"
                aria-label={t("filing.more")}
                aria-haspopup="menu"
              />
            }
          >
            {busy === `cover-${image.id}` || busy === `replace-${image.id}` ? (
              <Loader2 aria-hidden className="motion-safe:animate-spin" />
            ) : (
              <Ellipsis />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuGroup>
              {copyItems.map(({ label, diagnostic }) => (
                <DropdownMenuItem key={label} onClick={() => void copyDiagnostic(diagnostic)}>
                  {label}
                </DropdownMenuItem>
              ))}
              {canReplace && (
                <DropdownMenuItem disabled={!filingReady || busy !== null} onClick={onReplace}>
                  {t("filing.replace")}
                </DropdownMenuItem>
              )}
              {!cover && (
                <DropdownMenuItem disabled={busy !== null} onClick={onCover}>
                  {t("filing.makeCover")}
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={busy !== null || removeLocked}
              onClick={onRemove}
            >
              {t("filing.remove")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/**
 * 移除确认：被角色卡用着时列出位置并禁用确认；图片是真人唯一一张时提示改用移除真人。
 * 其余情况写明方舟侧素材会一起删除、不可恢复。
 */
function RemoveConfirm({
  human,
  target,
  refs,
  onCancel,
  onConfirm,
}: {
  human: VirtualHumanDto;
  target: RemoveTarget | null;
  refs: VirtualHumanRefDto[];
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation("editor");
  const blocking =
    target?.kind === "image" ? refs.filter((r) => r.imageId === target.image.id) : refs;
  const lastImage = target?.kind === "image" && human.images.length <= 1;
  const title =
    target?.kind === "image"
      ? t("filing.removeImageConfirm", {
          name: target.image.asset?.fileName ?? t("assetsUi.image"),
        })
      : t("filing.removeConfirm", { name: human.name });
  let description = t("filing.removeBody");
  if (blocking.length > 0) description = t("filing.removeBlocked");
  else if (lastImage) description = t("filing.lastImage", { name: human.name });
  const blocked = blocking.length > 0 || lastImage;

  return (
    <AlertDialog open={target !== null} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {blocking.length > 0 && (
          <ul className="grid max-h-48 gap-1.5 overflow-y-auto text-sm">
            {dedupeRefs(blocking).map((r) => (
              <li
                key={`${r.canvasId}-${r.nodeId}`}
                className="bg-chrome ring-chrome-border rounded-lg px-3 py-2 ring-1"
              >
                {t("filing.canvasRef", {
                  title: r.canvasTitle || t("filing.unknownCanvas"),
                  name: r.nodeName || t("filing.untitled"),
                })}
              </li>
            ))}
          </ul>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t("assetsUi.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={blocked} onClick={onConfirm}>
            {t("filing.confirmRemove")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** 同一张角色卡用了同一真人的多张图时只列一次 */
const dedupeRefs = (refs: VirtualHumanRefDto[]) => {
  const seen = new Set<string>();
  return refs.filter((r) => {
    const key = `${r.canvasId}-${r.nodeId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
