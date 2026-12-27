import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Check,
  CircleAlert,
  Clock,
  Link2,
  Loader2,
  Music2,
  Play,
  Plus,
  ScanFace,
  Upload,
  X,
} from "lucide-react";

import { mapAsset, uploadAsset } from "@/api/asset";
import type { AssetDto } from "@/api/asset/type";
import type { RefKind } from "@/api/model/type";
import { AssetPreview } from "@/components/assets/asset-preview";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocateNode } from "@/components/canvas-editor/use-focus-node";
import { HumanPickerDialog } from "@/components/virtual-human/human-picker-dialog";
import { DURATION, EASE_OUT, SPRING, TAP } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { ParamAsset } from "@/types";
import type { RefKey } from "@/utils/tasks/capabilities";
import type { CanvasFilingImage } from "@/utils/virtual-human/canvas-filing";

import { OfficialVoiceMenuContent, useOfficialVoices } from "./official-voice-picker";
import { RefThumb, usePromptRefs, type RefSource } from "./prompt-mention";
import { RefPeek } from "./use-ref-peek";

/** 引用条上的一个上游：接进来的节点，以及当前生成方式用不用得上它 */
export type RefItem = RefSource & {
  /** 当前生成方式用得上；用不上的（比如文生视频接了图片）变淡 */
  used: boolean;
  /** 上游还在生成 */
  running?: boolean;
};

/** 手动上传的参考素材：不是画布节点，只能在这里移除 */
export type ManualRef = {
  key: RefKey;
  assetId: string;
  asset?: ParamAsset;
};

/** 当前生成方式能上传哪种参考素材 */
export type UploadKind = {
  key: RefKey;
  kind: RefKind;
  label: string;
  /** 单个文件上限，MB */
  maxMb: number;
};

const ACCEPT: Record<RefKind, string> = { image: "image/*", video: "video/*", audio: "audio/*" };

const TILE =
  "relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-foreground/8 outline-none ring-1 ring-chrome-border transition-[box-shadow,opacity] duration-120 focus-visible:ring-2 focus-visible:ring-node-ring";

/** 当前参考图的备案状态和单图操作。 */
type RefFiling = {
  /** 缩略图状态；普通未备案参考图不显示徽标。 */
  status?: { label: string; tone: "ready" | "pending" | "attention" };
  /** 开始备案或查看已有记录。 */
  action?: { label: string; run: () => void };
};

/**
 * 缩略图右下角的备案状态角标。需要处理的状态带备案操作时是个按钮，点它直接进备案
 * （备案这张图 / 查看备案记录）；已备案等没有操作的只是标记。点缩略图本身仍是定位到节点。
 */
function RefFilingBadge({
  filing,
  name,
  disabled,
}: {
  filing: RefFiling;
  name: string;
  disabled?: boolean;
}) {
  const status = filing.status;
  if (!status) return null;
  const Icon = status.tone === "ready" ? Check : status.tone === "pending" ? Clock : CircleAlert;
  const className = cn(
    "right-[3px] bottom-[3px] bg-popover text-popover-foreground",
    status.tone === "pending" && "text-status-running",
    status.tone === "attention" && "text-status-warning",
  );
  if (!filing.action)
    return (
      <Badge className={cn("pointer-events-none", className)}>
        <span title={status.label} className="contents">
          <Icon aria-hidden="true" />
        </span>
      </Badge>
    );
  return (
    <button
      type="button"
      aria-label={`${name}：${filing.action.label}`}
      title={`${status.label} · ${filing.action.label}`}
      disabled={disabled}
      onClick={filing.action.run}
      className={cn(
        "focus-visible:ring-node-ring absolute z-10 grid size-4 cursor-pointer place-items-center rounded-[5px] bg-black/60 outline-none transition-colors hover:bg-black/85 focus-visible:ring-2 disabled:opacity-40 [&_svg]:size-2.5 [&_svg]:stroke-[2.4]",
        className,
      )}
    >
      <Icon aria-hidden="true" />
    </button>
  );
}

/** 缩略图右上角的 ×：连线来的是断开连线，手动上传的是移除素材 */
function RemoveButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type="button"
      whileTap={reduce || disabled ? undefined : TAP}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="focus-visible:ring-node-ring absolute top-0 right-0 z-10 grid size-6 cursor-pointer place-items-center rounded-full text-white outline-none focus-visible:ring-2 disabled:opacity-40 [&_svg]:size-[18px] [&_svg]:rounded-full [&_svg]:bg-black/65 [&_svg]:p-[3px] [&_svg]:stroke-[2.4] hover:[&_svg]:bg-black/90"
    >
      <X />
    </motion.button>
  );
}

/** 编号来自最终任务输入。一个图片素材可能同时由上游节点和手动选择提供。 */
function ImagePosition({ index }: { index: number | undefined }) {
  if (!index) return null;
  return (
    <span
      data-slot="ref-position"
      aria-hidden
      className="pointer-events-none absolute bottom-[3px] left-[3px] grid h-[18px] min-w-[18px] place-items-center rounded-md bg-black/70 px-1 text-[11px] leading-none font-semibold text-white tabular-nums"
    >
      {index}
    </span>
  );
}

const KIND_BY_KEY: Record<RefKey, RefKind> = { images: "image", videos: "video", audios: "audio" };

/** 缩略图角上的小标：左上是「来自连线」，右下标视频 */
function Badge({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "absolute grid size-4 place-items-center rounded-[5px] bg-black/60 text-white [&_svg]:size-2.5 [&_svg]:stroke-[2.4]",
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * 引用条（设计稿 6.7）：所有种类节点的面板顶部都有，列出接进来的全部上游，按连线先后排。
 * 点一格就把视口飞到画布上的源节点（不改选中，面板保持打开）；悬停时 chip 和源节点一起描边。
 * 每格右上角的 × 删掉这份引用：连线来的断开连线（⌘Z 可恢复），手动上传的移除素材。
 * 末尾的「+」从画布里挑接得上的素材（自动连线），或者上传一份参考素材。
 */
export function RefStrip({
  items,
  imageOrder,
  manual,
  candidates,
  onLink,
  onUnlink,
  uploadKinds,
  onUpload,
  officialVoice,
  onRemoveManual,
  errors,
  notices = [],
  referencePrompt,
  menuActions,
  humanPicker,
  filingItems,
  disabled,
}: {
  items: RefItem[];
  /** 已按任务输入去重、排序的图片。角色补充图也占用图号。 */
  imageOrder?: ReadonlyArray<Pick<CanvasFilingImage, "keys">>;
  manual: ManualRef[];
  /** 打开「+」菜单时现取：画布里还没连、接得上的素材 */
  candidates: () => RefSource[];
  onLink: (source: RefSource) => void;
  /** 断开某个上游的连线 */
  onUnlink: (sourceId: string) => void;
  uploadKinds: UploadKind[];
  onUpload: (key: RefKey, assetId: string | number, asset: ParamAsset) => void;
  /** 模型支持参考音频时的 音色库入口；回调负责写进 audios 并切到收音频的生成方式 */
  officialVoice?: {
    onPick: (asset: AssetDto) => void;
    disabled?: boolean;
  };
  onRemoveManual: (key: RefKey, assetId: string) => void;
  /** 参考素材相关的校验错误 */
  errors: string[];
  /** 非阻断提示：角色卡的声音未生效、参考图被截断等，提交照常进行 */
  notices?: string[];
  referencePrompt?: { action: string; hint: string };
  menuActions?: ReactNode;
  humanPicker?: {
    channel?: string;
    onConfirm: (assets: AssetDto[]) => void;
  };
  filingItems?: ReadonlyMap<string, RefFiling>;
  disabled?: boolean;
}) {
  const { t } = useTranslation(["canvas", "generation"]);
  const refs = usePromptRefs();
  const locate = useLocateNode();
  const reduce = useReducedMotion();
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const positions = new Map<string, number>();
  if (imageOrder && imageOrder.length > 1) {
    imageOrder.forEach((image, index) => {
      for (const key of image.keys) positions.set(key, index + 1);
    });
  }
  const uploads = manual.map((ref) => {
    const kind = ref.asset?.mediaType ?? KIND_BY_KEY[ref.key];
    const name = ref.asset?.fileName || t("generation:record.asset", { id: ref.assetId });
    return { ref, kind, name };
  });
  const previews = uploads.flatMap(({ ref, kind, name }) => {
    const url = ref.asset?.url;
    if (!url) return [];
    const id = ref.assetId;
    return [
      { id, label: name, asset: mapAsset({ id, kind, url, file_name: ref.asset?.fileName }) },
    ];
  });
  const [choices, setChoices] = useState<RefSource[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [humanPickerOpen, setHumanPickerOpen] = useState(false);
  const voices = useOfficialVoices();

  // 新连上的素材排在最后，滚到能看见它
  const count = items.length + manual.length;
  const lastCount = useRef(count);
  useEffect(() => {
    if (count > lastCount.current)
      scroller.current?.scrollTo({
        left: scroller.current.scrollWidth,
        behavior: reduce ? "instant" : "smooth",
      });
    lastCount.current = count;
  }, [count, reduce]);

  const upload = async (file: File) => {
    const target = uploadKinds.find((item) => file.type.startsWith(`${item.kind}/`));
    if (!target) {
      setUploadError(t("mediaNode.unsupportedRef"));
      return;
    }
    if (file.size > target.maxMb * 1024 * 1024) {
      setUploadError(
        t("generation:capabilities.upload.tooLarge", { label: target.label, maxMb: target.maxMb }),
      );
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const uploaded = await uploadAsset(file);
      onUpload(target.key, uploaded.id, {
        url: uploaded.url,
        fileName: uploaded.fileName ?? file.name,
        mediaType: target.kind,
      });
    } catch {
      setUploadError(t("mediaNode.refUploadError"));
    } finally {
      setUploading(false);
    }
  };

  const enter = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 } }
    : { initial: { opacity: 0, scale: 0.6 }, animate: { opacity: 1, scale: 1 } };
  const exit = { opacity: 0, transition: { duration: DURATION.base * 0.7, ease: EASE_OUT } };
  const messages = [uploadError, ...errors].filter(Boolean);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div
        data-slot="reference-strip"
        ref={scroller}
        className="nowheel -m-0.5 flex min-w-0 items-center gap-2 overflow-x-auto p-0.5 [scrollbar-width:none]"
      >
        <AnimatePresence initial={false}>
          {items.map((item) => {
            const filing = filingItems?.get(`source:${item.id}`);
            const unlink = () => {
              refs?.setHighlight(null);
              onUnlink(item.id);
            };
            const lit = refs?.highlight === item.id;
            const empty = item.kind === "script" ? !item.text?.trim() : !item.src;
            const index = positions.get("source:" + item.id);
            const position = index ? t("editor:filing.referenceNum", { index }) : undefined;
            const note =
              item.running || empty
                ? t("mediaNode.notReady")
                : item.used
                  ? ""
                  : t("mediaNode.unused");
            const description = [position, note].filter(Boolean).join(" · ");
            return (
              // 悬停 / 聚焦时弹出大图（设计稿 10.1）；RefPeek 带着 key 站在 AnimatePresence 的直接子级上
              <RefPeek
                key={item.id}
                target={item}
                alt={t("mediaNode.previewRef", { name: item.label })}
              >
                {(peek) => (
                  <motion.span
                    {...enter}
                    {...peek}
                    exit={exit}
                    transition={SPRING}
                    onMouseEnter={() => refs?.setHighlight(item.id)}
                    onMouseLeave={() => refs?.setHighlight(null)}
                    className={cn(
                      TILE,
                      "hover:ring-node-ring focus-within:ring-node-ring hover:ring-2",
                      lit && "ring-node-ring ring-2",
                      empty && "ring-foreground/12 bg-transparent ring-[1.5px] ring-inset",
                    )}
                  >
                    <motion.button
                      type="button"
                      whileTap={reduce ? undefined : TAP}
                      title={t("mediaNode.locateRef", {
                        name: [item.label, description].filter(Boolean).join(" · "),
                      })}
                      aria-description={description || undefined}
                      aria-label={t("mediaNode.locateRef", { name: item.label })}
                      onClick={() => locate(item.id)}
                      className={cn("size-full outline-none", !item.used && "opacity-40")}
                    >
                      <RefThumb source={item} />
                    </motion.button>
                    <ImagePosition index={index} />
                    {filing && (
                      <RefFilingBadge filing={filing} name={item.label} disabled={disabled} />
                    )}
                    <Badge className="pointer-events-none top-[3px] left-[3px]">
                      <Link2 />
                    </Badge>
                    {item.kind === "video" && !empty && (
                      <Badge className="pointer-events-none right-[3px] bottom-[3px]">
                        <Play />
                      </Badge>
                    )}
                    <RemoveButton
                      label={t("mediaNode.unlink", { name: item.label })}
                      disabled={disabled}
                      onClick={unlink}
                    />
                  </motion.span>
                )}
              </RefPeek>
            );
          })}
          {uploads.map(({ ref, kind, name }) => {
            const index = ref.key === "images" ? positions.get("asset:" + ref.assetId) : undefined;
            const position = index ? t("editor:filing.referenceNum", { index }) : undefined;
            const filing =
              ref.key === "images" ? filingItems?.get(`asset:${ref.assetId}`) : undefined;
            const remove = () => onRemoveManual(ref.key, ref.assetId);
            const thumb = (
              <RefThumb
                source={{
                  id: ref.assetId,
                  kind,
                  label: name,
                  src: ref.asset?.url,
                  mediaType: kind,
                }}
              />
            );
            return (
              <RefPeek
                key={`${ref.key}:${ref.assetId}`}
                target={{
                  kind,
                  mediaType: kind,
                  src: ref.asset?.url,
                }}
                alt={t("mediaNode.previewRef", { name })}
              >
                {(peek) => (
                  <motion.span
                    {...enter}
                    {...peek}
                    exit={exit}
                    transition={SPRING}
                    title={[t("mediaNode.manualRef", { name }), position]
                      .filter(Boolean)
                      .join(" · ")}
                    data-ref-kind={kind}
                    className={cn(TILE, "focus-within:ring-node-ring focus-within:ring-2")}
                  >
                    {ref.asset?.url ? (
                      <motion.button
                        type="button"
                        data-slot="preview-manual-ref"
                        aria-label={t("mediaNode.openManualRef", { name })}
                        aria-description={position}
                        whileTap={reduce ? undefined : TAP}
                        onClick={() => setPreviewId(ref.assetId)}
                        className="size-full cursor-zoom-in outline-none"
                      >
                        {thumb}
                      </motion.button>
                    ) : (
                      thumb
                    )}
                    <ImagePosition index={index} />
                    {filing && <RefFilingBadge filing={filing} name={name} disabled={disabled} />}
                    <RemoveButton
                      label={t("mediaNode.removeRef", { name })}
                      disabled={disabled}
                      onClick={remove}
                    />
                  </motion.span>
                )}
              </RefPeek>
            );
          })}
        </AnimatePresence>

        <DropdownMenu
          modal={false}
          onOpenChange={(open) => {
            if (open) {
              setChoices(candidates());
            }
          }}
        >
          <DropdownMenuTrigger
            disabled={disabled || uploading}
            aria-label={referencePrompt?.action ?? t("mediaNode.references")}
            title={referencePrompt?.hint ?? t("mediaNode.referenceHint")}
            className={cn(
              TILE,
              "text-muted-foreground hover:text-foreground bg-foreground/5 ring-foreground/8 hover:bg-foreground/10 disabled:opacity-50",
              referencePrompt && "flex w-auto gap-1 px-2.5 text-xs",
            )}
          >
            {uploading ? (
              <Loader2 className="size-5 motion-safe:animate-spin" />
            ) : (
              <Plus className="size-5" />
            )}
            {referencePrompt?.action}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64" align="start" sideOffset={6}>
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("mediaNode.autoLink")}</DropdownMenuLabel>
              {choices.length === 0 && (
                <p className="text-muted-foreground px-1.5 py-2 text-xs">
                  {t("mediaNode.noReference")}
                </p>
              )}
              {choices.map((choice) => (
                <DropdownMenuItem key={choice.id} onClick={() => onLink(choice)}>
                  <span className="bg-foreground/10 size-7 shrink-0 overflow-hidden rounded-md">
                    <RefThumb source={choice} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{choice.label}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            {humanPicker && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setHumanPickerOpen(true)}>
                  <ScanFace />
                  {t("mediaNode.selectPerson")}
                </DropdownMenuItem>
              </>
            )}
            {officialVoice && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuSub
                  onOpenChange={(open) => {
                    if (open && !disabled && !officialVoice.disabled) voices.load();
                  }}
                >
                  <DropdownMenuSubTrigger disabled={disabled || officialVoice.disabled}>
                    <Music2 />
                    {t("officialVoicePicker.library")}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-60">
                    <OfficialVoiceMenuContent {...voices} onPick={officialVoice.onPick} />
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </>
            )}
            {uploadKinds.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => inputRef.current?.click()}>
                  <Upload />
                  {t("mediaNode.uploadRef")}
                  <span className="text-muted-foreground ml-auto text-[11px]">
                    {uploadKinds
                      .map((item) => t(`generation:capabilities.refKind.${item.kind}`))
                      .join(" / ")}
                  </span>
                </DropdownMenuItem>
              </>
            )}
            {menuActions}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={uploadKinds.map((item) => ACCEPT[item.kind]).join(",")}
        className="sr-only"
        aria-hidden
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      {previews.length > 0 && (
        <AssetPreview
          entries={previews}
          targetId={previewId}
          countLabel={t("generation:capabilities.upload.fallbackLabel")}
          onTargetChange={setPreviewId}
          onClose={() => setPreviewId(null)}
        />
      )}
      {humanPicker && (
        <HumanPickerDialog
          open={humanPickerOpen}
          channel={humanPicker.channel}
          pickImage
          onOpenChange={setHumanPickerOpen}
          onConfirm={humanPicker.onConfirm}
        />
      )}
      {messages.length > 0 && <p className="text-destructive text-xs">{messages[0]}</p>}
      {referencePrompt && <p className="text-muted-foreground text-xs">{referencePrompt.hint}</p>}
      {notices.map((notice) => (
        <p key={notice} data-slot="ref-notice" className="text-status-warning text-xs">
          {notice}
        </p>
      ))}
    </div>
  );
}
