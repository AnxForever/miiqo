import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link2, Loader2, Upload, X } from "lucide-react";

import { uploadAsset } from "@/api/asset";
import type { Capabilities, GenerationOp, RefKind } from "@/api/model/type";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ParamAsset } from "@/types";
import { ParamChoices } from "./param-choices";
import { MediaPreview, VideoPoster } from "./media-preview";
import { OfficialVoicePicker } from "./official-voice-picker";
import {
  effectiveValue,
  manualRefs,
  openParams,
  paramDisplayLabel,
  paramDisplayValue,
  refKindsOf,
  refUploadError,
  REF_KEYS,
  toAssetNumber,
  type Bindings,
  type ParamEntry,
  type RefKey,
} from "@/utils/tasks/capabilities";

/** 画布里已经有的、可以直接拿来当参考素材的素材 */
export type AssetChoice = {
  assetId: string;
  url: string;
  label: string;
  mediaType: RefKind;
};

type VideoParamPanelProps = {
  caps: Capabilities;
  op?: GenerationOp;
  params: Record<string, unknown>;
  paramAssets?: Record<string, ParamAsset>;
  /** 每个输入口由哪些上游连线提供 */
  bindings: Bindings;
  /** 输入名 -> 标红原因 */
  errors: Record<string, string>;
  /** 点过生成之后才标红，避免刚打开面板就一片红 */
  showErrors: boolean;
  disabled?: boolean;
  onChange: (name: string, value: unknown) => void;
  onAddRef: (key: RefKey, assetId: string | number, asset: ParamAsset) => void;
  onRemoveRef: (key: RefKey, assetId: string | number) => void;
  listAssets: (type: RefKind) => AssetChoice[];
  /** 只画参考素材、只画生成参数，还是都画（缺省都画） */
  section?: "all" | "refs" | "params";
};

const ACCEPT: Record<RefKind, string> = { image: "image/*", video: "video/*", audio: "audio/*" };

const RATIO_RE = /^(\d+):(\d+)$/;
const isRatioParam = (field: ParamEntry) =>
  field.type === "enum" &&
  (field.options ?? []).every(
    (option) => RATIO_RE.test(String(option)) || /^auto$/i.test(String(option)),
  );

/** 数字参数（如时长）：滑块 + 数字输入框 + 单位，滑块下标注最短 / 最长 */
function NumberControl({
  field,
  value,
  disabled,
  errorId,
  onChange,
}: {
  field: ParamEntry;
  value: unknown;
  disabled?: boolean;
  errorId?: string;
  onChange: (value: unknown) => void;
}) {
  const { t } = useTranslation("generation");
  /** 清空输入时先留出下一位数字的位置，失焦才在输入框里显示默认值。 */
  const [editingEmpty, setEditingEmpty] = useState(false);
  const min = field.min ?? 0;
  const max = field.max ?? min;
  const n = typeof value === "number" ? value : Number(value);
  const current = Number.isFinite(n) ? n : min;
  const sliderValue = Math.min(Math.max(current, min), max);
  const unit = field.unit === "秒" ? t("parameterPanel.secondUnit") : field.unit;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <input
          type="range"
          aria-invalid={!!errorId}
          aria-describedby={errorId}
          aria-valuetext={paramDisplayValue(field, sliderValue)}
          aria-label={paramDisplayLabel(field)}
          min={min}
          max={max}
          step={field.step ?? 1}
          value={sliderValue}
          disabled={disabled}
          className="nodrag accent-(--group-blue) focus-visible:outline-node-ring h-8 min-w-0 flex-1 cursor-pointer rounded-lg focus-visible:outline-2 disabled:opacity-50"
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <Input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={field.step ?? 1}
          disabled={disabled}
          aria-invalid={!!errorId}
          aria-describedby={errorId}
          aria-label={t("parameterPanel.numericValue", { label: paramDisplayLabel(field) })}
          className="h-9 w-[4.75rem] rounded-xl px-2 text-center text-base tabular-nums sm:text-sm"
          value={editingEmpty || value === undefined || value === null ? "" : String(value)}
          onBlur={() => setEditingEmpty(false)}
          onChange={(event) => {
            const raw = event.target.value;
            setEditingEmpty(raw === "");
            onChange(raw === "" ? undefined : Number(raw));
          }}
        />
        {unit && <span className="text-muted-foreground text-xs">{unit}</span>}
      </div>
      <div className="text-muted-foreground flex justify-between text-[10px]">
        <span>{t("parameterPanel.min", { value: paramDisplayValue(field, min) })}</span>
        <span>{t("parameterPanel.max", { value: paramDisplayValue(field, max) })}</span>
      </div>
    </div>
  );
}

/** 一个生成参数的标题和控件；开拍设置的资产图片参数也用它，和画布节点的参数面板长得一样 */
export function ParamRow({
  field,
  params,
  error,
  disabled,
  onChange,
}: {
  field: ParamEntry;
  params: Record<string, unknown>;
  error?: string;
  disabled?: boolean;
  onChange: (name: string, value: unknown) => void;
}) {
  const { t } = useTranslation("generation");
  const label = paramDisplayLabel(field);
  const value = effectiveValue(field, params, field.name);
  const id = useId();
  const errorId = error ? id : undefined;
  const set = (next: unknown) => onChange(field.name, next);
  let control;
  if (field.type === "number") {
    control = (
      <NumberControl
        field={field}
        value={value}
        disabled={disabled}
        errorId={errorId}
        onChange={set}
      />
    );
  } else if (field.type === "boolean") {
    control = (
      <ParamChoices
        label={label}
        options={[
          { value: true, text: t("parameterPanel.on") },
          { value: false, text: t("parameterPanel.off") },
        ]}
        value={value === true}
        errorId={errorId}
        disabled={disabled}
        onChange={set}
      />
    );
  } else {
    const ratios = isRatioParam(field);
    control = (
      <ParamChoices
        label={label}
        options={(field.options ?? []).map((option) => ({
          value: option,
          text: paramDisplayValue(field, option),
          ratio: ratios ? String(option) : undefined,
        }))}
        value={value}
        disabled={disabled}
        errorId={errorId}
        onChange={set}
      />
    );
  }
  return (
    <div
      className="flex min-w-0 flex-col gap-1.5"
      data-slot="generation-param"
      data-param={field.name}
    >
      <span className="text-foreground/80 text-xs font-medium wrap-anywhere">{label}</span>
      {control}
      {error && (
        <p id={errorId} role="alert" className="text-destructive text-xs wrap-anywhere">
          {error}
        </p>
      )}
    </div>
  );
}

/** 一种参考素材：已连接 / 上限、来源、手动添加的素材，以及上传 / 选画布素材 */
function RefCard({
  refKey,
  kind,
  label,
  max,
  maxMb,
  links,
  manual,
  assets,
  error,
  disabled,
  onAdd,
  onRemove,
  listAssets,
}: {
  refKey: RefKey;
  kind: RefKind;
  label: string;
  max: number;
  maxMb: number;
  links: Bindings["images"];
  manual: string[];
  assets?: Record<string, ParamAsset>;
  error?: string;
  disabled?: boolean;
  onAdd: VideoParamPanelProps["onAddRef"];
  onRemove: VideoParamPanelProps["onRemoveRef"];
  listAssets: VideoParamPanelProps["listAssets"];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [choices, setChoices] = useState<AssetChoice[]>([]);
  const linkedIds = links.map((link) => toAssetNumber(link.assetId)).filter((id) => id !== null);
  const used = new Set([...linkedIds.map(String), ...manual]).size;
  const full = used >= max;

  const upload = async (file: File) => {
    // 与首页输入卡片共用同一套校验（数量、大小、文案）
    const reason = refUploadError({ on: true, max, max_mb: maxMb }, kind, file, used);
    if (reason) {
      setUploadError(reason);
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const uploaded = await uploadAsset(file);
      onAdd(refKey, uploaded.id, {
        url: uploaded.url,
        fileName: uploaded.fileName ?? file.name,
        mediaType: kind,
      });
    } catch {
      setUploadError("上传失败，请重试");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className={cn("tabular-nums", full ? "text-foreground" : "text-muted-foreground")}>
          {used} / {max}
        </span>
      </div>
      {links.map((link) => (
        <span
          key={link.edgeId}
          className="bg-muted text-muted-foreground inline-flex max-w-full items-center gap-1 self-start rounded-md px-1.5 py-0.5 text-xs"
          title={`来自：${link.sourceLabel}`}
        >
          <Link2 className="size-3 shrink-0" />
          <span className="truncate">来自：{link.sourceLabel}</span>
        </span>
      ))}
      {manual.map((assetId) => {
        const asset = assets?.[assetId];
        return (
          <div
            key={assetId}
            className="bg-muted/50 flex items-center gap-2 rounded-lg border p-1.5"
          >
            {asset?.url && kind === "image" && (
              <span className="size-9 shrink-0 overflow-hidden rounded">
                <MediaPreview src={asset.url} mode="thumb" fit="cover" />
              </span>
            )}
            {asset?.url && kind === "video" && (
              <span className="size-9 shrink-0 overflow-hidden rounded">
                <VideoPoster src={asset.url} iconClassName="size-4" />
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-xs">
              {asset?.fileName ?? `素材 #${assetId}`}
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="移除素材"
              disabled={disabled}
              onClick={() => onRemove(refKey, assetId)}
            >
              <X />
            </Button>
          </div>
        );
      })}
      <div className="flex gap-1.5">
        <Button
          variant="outline"
          size="xs"
          disabled={disabled || uploading || full}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? <Loader2 className="animate-spin" /> : <Upload />}
          上传
        </Button>
        {kind === "audio" && (
          <OfficialVoicePicker
            disabled={disabled || full}
            onPick={(asset) =>
              onAdd(refKey, asset.id, {
                url: asset.url,
                fileName: asset.fileName ?? "音色",
                mediaType: asset.kind,
              })
            }
          />
        )}
        <DropdownMenu
          modal={false}
          onOpenChange={(open) => {
            if (open) setChoices(listAssets(kind));
          }}
        >
          <DropdownMenuTrigger
            disabled={disabled || full}
            className="border-border bg-background hover:bg-muted inline-flex h-7 items-center gap-1.5 rounded-[min(var(--radius-md),10px)] border px-2 text-xs font-medium disabled:opacity-50"
          >
            <Link2 className="size-3.5" />
            画布素材
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56" align="start" sideOffset={6}>
            <DropdownMenuGroup>
              <DropdownMenuLabel>选择画布里已有的素材</DropdownMenuLabel>
              {choices.length === 0 && (
                <p className="text-muted-foreground px-1.5 py-2 text-xs">
                  画布里还没有可用的{label}
                </p>
              )}
              {choices.map((choice) => (
                <DropdownMenuItem
                  key={choice.assetId}
                  onClick={() =>
                    onAdd(refKey, choice.assetId, {
                      url: choice.url,
                      fileName: choice.label,
                      mediaType: choice.mediaType,
                    })
                  }
                >
                  <span className="truncate">{choice.label}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="text-muted-foreground self-center text-[10px]">单个 ≤ {maxMb} MB</span>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT[kind]}
        className="sr-only"
        aria-hidden
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      {(error || uploadError) && <p className="text-destructive text-xs">{uploadError ?? error}</p>}
    </div>
  );
}

/**
 * 按模型能力（capabilities）渲染的参数面板：先是当前生成方式能引用的参考素材（每种一张卡，
 * 显示已连接 / 上限），再是开放给用户的生成参数（按 capabilities.params 的书写顺序）。
 * 提示词由输入框负责，生成方式由底栏的下拉负责，这里不重复画。
 */
export function VideoParamPanel({
  caps,
  op,
  params,
  paramAssets,
  bindings,
  errors,
  showErrors,
  disabled,
  onChange,
  onAddRef,
  onRemoveRef,
  listAssets,
  section = "all",
}: VideoParamPanelProps) {
  const kinds = section === "params" ? [] : refKindsOf(caps, op);
  const fields = section === "refs" ? [] : openParams(caps);
  const textOnly = section !== "params" && !!op && kinds.length === 0;
  if (kinds.length === 0 && fields.length === 0 && !textOnly) return null;

  return (
    <div
      className={cn(
        "nowheel flex min-w-0 flex-col gap-3.5 px-1 py-1",
        section !== "params" && "overflow-y-auto overscroll-contain",
        section === "refs" && "max-h-56",
        section === "all" && "max-h-72",
      )}
    >
      {textOnly && (
        <p className="text-muted-foreground text-xs">当前方式只用文字，不使用参考素材</p>
      )}
      {REF_KEYS.filter((ref) => kinds.includes(ref.kind)).map((ref) => (
        <RefCard
          key={ref.key}
          refKey={ref.key}
          kind={ref.kind}
          label={ref.label}
          max={caps.refs[ref.kind].max}
          maxMb={caps.refs[ref.kind].max_mb}
          links={bindings[ref.key]}
          manual={manualRefs(params, ref.key).map(String)}
          assets={paramAssets}
          error={showErrors ? errors[ref.key] : undefined}
          disabled={disabled}
          onAdd={onAddRef}
          onRemove={onRemoveRef}
          listAssets={listAssets}
        />
      ))}
      {fields.map((field) => (
        <ParamRow
          key={field.name}
          field={field}
          params={params}
          error={showErrors ? errors[field.name] : undefined}
          disabled={disabled}
          onChange={onChange}
        />
      ))}
    </div>
  );
}
