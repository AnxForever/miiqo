import { useTranslation } from "react-i18next";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useReducedMotion } from "motion/react";
import { Notice } from "@/components/admin-ui/notice";
import { WritingLight } from "@/components/miiqo/writing-light";
import { ImagePlus, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";

import { createShowcaseItem, updateShowcaseItem } from "@/api/admin/showcase";
import type { ShowcaseAdminItem } from "@/api/admin/showcase/type";
import { uploadAsset } from "@/api/asset";
import type { AssetDto } from "@/api/asset/type";
import { FormField } from "@/components/admin-ui/form-field";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/admin-ui/sheet";
import { DialogSession } from "@/components/dialog-session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { captureVideoFrame } from "@/utils/showcase/poster";
import { PROMPT_MAX } from "@/utils/showcase/rules";

import { useAliveRef } from "../../use-admin";

/** 封面的来源：保持现有的、自动截取第一帧、自己上传一张图、不要封面 */
type CoverMode = "keep" | "auto" | "upload" | "none";

/** 按字符数（不是 UTF-16 码元）算字数，和后端「≤80 字」一致 */
const charCount = (text: string) => [...text].length;

/**
 * 上传视频 / 编辑作品的抽屉（宽 460px，设计稿）。
 * 上传：拖入或选择视频，选完立刻上传，上传完才能保存；封面默认由浏览器从起始秒截一帧一起传，
 * 不需要后端装 ffmpeg；也可以自己上传一张图。
 * 编辑：能改提示词、模型标签、起始秒、封面和启用状态；「替换视频」重新选一个文件，保存时换掉。
 * @param item 正在编辑的作品；null 表示上传新视频
 * @param open 是否打开
 * @param onSaved 保存成功，带回服务端返回的作品
 */
export function ShowcaseSheet({
  open,
  item,
  onClose,
  onSaved,
}: {
  open: boolean;
  item: ShowcaseAdminItem | null;
  onClose: () => void;
  onSaved: (item: ShowcaseAdminItem) => void;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <SheetContent
        showCloseButton={!pending}
        className="data-[side=right]:sm:max-w-[460px] motion-reduce:transition-none"
      >
        <DialogSession open={open}>
          <SheetForm
            saving={pending}
            setSaving={setPending}
            key={item?.id ?? "new"}
            item={item}
            onClose={onClose}
            onSaved={onSaved}
          />
        </DialogSession>
      </SheetContent>
    </Sheet>
  );
}

function SheetForm({
  saving,
  setSaving,
  item,
  onClose,
  onSaved,
}: {
  item: ShowcaseAdminItem | null;
  saving: boolean;
  setSaving: (value: boolean) => void;
  onClose: () => void;
  onSaved: (item: ShowcaseAdminItem) => void;
}) {
  const { t } = useTranslation("admin");
  const aliveRef = useAliveRef();
  const fileInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const editing = item !== null;

  /** 本次新选的视频：新增时就是它，编辑时表示「替换视频」 */
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoAsset, setVideoAsset] = useState<AssetDto | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [coverMode, setCoverMode] = useState<CoverMode>(
    editing ? (item.poster_url ? "keep" : "none") : "auto",
  );
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState(item?.prompt ?? "");
  const [modelLabel, setModelLabel] = useState(item?.model_label ?? "");
  const [startSec, setStartSec] = useState(String(item?.start_sec ?? 0));
  const [enabled, setEnabled] = useState(item?.enabled ?? true);
  const reduce = useReducedMotion();
  const lock = useRef(false);
  const transfer = useRef<AbortController | null>(null);
  const [issue, setIssue] = useState<"uploadFailed" | "saveFailed" | null>(null);
  const movie = useRef<HTMLVideoElement>(null);
  // 作品保存失败后仍可重用已上传的封面。自动封面由视频和起始位置共同决定。
  const posterCache = useRef<{ source: File; at: number | null; id: number } | null>(null);
  const [metadata, setMetadata] = useState(0);
  const duration = metadata || (videoFile ? videoAsset?.durationMs : item?.duration_ms) || 0;
  useEffect(() => () => transfer.current?.abort(), []);
  const [touched, setTouched] = useState(false);

  const promptLength = charCount(prompt.trim());
  const start = Number(startSec);
  const errors = {
    prompt:
      promptLength === 0
        ? t("showcase.promptRequired")
        : promptLength > PROMPT_MAX
          ? t("showcase.promptTooLong", { max: PROMPT_MAX })
          : "",
    start:
      startSec.trim() === "" || !Number.isFinite(start) || start < 0
        ? t("showcase.startNonnegative")
        : start > 3600
          ? t("showcase.startRange")
          : duration > 0 && start * 1000 >= duration
            ? t("showcase.startBeforeEnd", { seconds: duration / 1000 })
            : "",
    video: (!editing || videoFile) && !videoAsset ? t("showcase.uploadVideoFirst") : "",
    cover: coverMode === "upload" && !coverFile ? t("showcase.chooseCoverRequired") : "",
  };
  const invalid = Object.values(errors).some(Boolean);

  /** 选视频：立刻上传，上传期间不能保存。编辑时选新视频等于替换，旧封面不再对应，默认改成自动截取 */
  const pickVideo = async (file: File) => {
    if (lock.current) return;
    if (!file.type.startsWith("video/")) {
      toast.error(t("showcase.dropVideo"));
      return;
    }
    transfer.current?.abort();
    const upload = new AbortController();
    transfer.current = upload;
    setIssue(null);
    setMetadata(0);
    setVideoFile(file);
    setVideoAsset(null);
    setUploading(true);
    if (coverMode === "keep") setCoverMode("auto");
    try {
      const asset = await uploadAsset(file, { signal: upload.signal });
      if (aliveRef.current && !upload.signal.aborted) setVideoAsset(asset);
    } catch {
      if (aliveRef.current && !upload.signal.aborted) {
        setVideoFile(null);
        setMetadata(0);
        setIssue("uploadFailed");
        if (editing) setCoverMode(item.poster_url ? "keep" : "none");
      }
    } finally {
      if (transfer.current === upload) {
        transfer.current = null;
        if (aliveRef.current) setUploading(false);
      }
    }
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    void pickVideo(file);
  };

  /** 算出要用的封面素材 ID：undefined 表示不动，null 表示清空 */
  const resolvePoster = async (): Promise<number | null | undefined> => {
    if (coverMode === "keep") return undefined;
    if (coverMode === "none") return editing ? null : undefined;
    const source = coverMode === "auto" ? videoFile : coverFile;
    if (!source) return undefined;
    const at = coverMode === "auto" ? start : null;
    const cached = posterCache.current;
    if (cached?.source === source && cached.at === at) return cached.id;
    let file = source;
    if (at !== null) {
      try {
        file = await captureVideoFrame(source, at);
      } catch {
        if (aliveRef.current) toast.warning(t("showcase.coverFailed"));
        return editing ? null : undefined;
      }
    }
    if (!aliveRef.current) return undefined;
    const upload = new AbortController();
    transfer.current = upload;
    try {
      const id = Number((await uploadAsset(file, { signal: upload.signal })).id);
      posterCache.current = { source, at, id };
      return id;
    } finally {
      transfer.current = null;
    }
  };

  const save = async () => {
    setTouched(true);
    if (invalid || lock.current || transfer.current || uploading) return;
    lock.current = true;
    setIssue(null);
    setSaving(true);
    try {
      const poster = await resolvePoster();
      if (!aliveRef.current) return;
      const saved = editing
        ? await updateShowcaseItem(item.id, {
            prompt: prompt.trim(),
            model_label: modelLabel.trim(),
            start_sec: start,
            enabled,
            ...(videoAsset && { asset_id: Number(videoAsset.id) }),
            ...(poster !== undefined && { poster_asset_id: poster }),
          })
        : await createShowcaseItem({
            asset_id: Number(videoAsset!.id),
            poster_asset_id: poster ?? null,
            prompt: prompt.trim(),
            model_label: modelLabel.trim(),
            start_sec: start,
            enabled,
          });
      if (!aliveRef.current) return;
      toast.success(t("showcase.saved"));
      onSaved(saved);
      onClose();
    } catch {
      if (aliveRef.current) setIssue("saveFailed");
    } finally {
      lock.current = false;
      if (aliveRef.current) setSaving(false);
    }
  };

  /** 本地选的视频预览：对象地址只在文件变化时生成，卸载或换文件时释放 */
  const localUrl = useMemo(() => (videoFile ? URL.createObjectURL(videoFile) : null), [videoFile]);
  useEffect(() => () => (localUrl ? URL.revokeObjectURL(localUrl) : undefined), [localUrl]);
  const videoPreview = localUrl ?? (editing ? item.video_url : null);

  /** 封面可选的来源：编辑且没换视频时能保持现有；有本地视频时能自动截取；都能上传或不要 */
  const coverOptions: { value: CoverMode; label: string }[] = [
    ...(editing && item.poster_url && !videoFile
      ? [{ value: "keep" as const, label: t("showcase.keepCover") }]
      : []),
    ...(videoFile ? [{ value: "auto" as const, label: t("showcase.captureCover") }] : []),
    { value: "upload", label: t("showcase.uploadImage") },
    { value: "none", label: t("showcase.noCover") },
  ];

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <SheetHeader className="border-b px-5 py-4.5">
        <SheetTitle className="text-base font-semibold">
          {editing ? t("showcase.editClip") : t("showcase.uploadVideo")}
        </SheetTitle>
        <SheetDescription className="sr-only">{t("showcase.captionDescription")}</SheetDescription>
      </SheetHeader>

      <fieldset
        disabled={saving}
        className="grid min-h-0 min-w-0 flex-1 content-start gap-4.5 overflow-y-auto overscroll-contain p-5"
      >
        <FormField label={t("showcase.video")} error={touched ? errors.video : undefined}>
          {videoPreview ? (
            <div className="bg-stage relative aspect-video overflow-hidden rounded-xl">
              <video
                key={videoPreview}
                src={videoPreview}
                muted
                loop
                playsInline
                autoPlay={!reduce}
                controls
                ref={movie}
                onLoadedMetadata={(event) => {
                  const video = event.currentTarget;
                  if (Number.isFinite(video.duration))
                    setMetadata(Math.round(video.duration * 1000));
                  if (start > 0 && start < video.duration) video.currentTime = start;
                }}
                className="absolute inset-0 size-full object-contain"
              />
              {uploading && (
                <div className="bg-background/70 absolute inset-0 grid place-items-center text-sm backdrop-blur-sm">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="size-4 motion-safe:animate-spin" />
                    {t("showcase.uploading")}
                  </span>
                </div>
              )}
              {!uploading && (
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="bg-cover-scrim text-cover-foreground focus-visible:ring-cover-foreground/70 absolute right-2 top-2 inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs outline-none focus-visible:ring-2"
                >
                  <Upload className="size-3.5" />
                  {t("showcase.replaceVideo")}
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={cn(
                "text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 grid aspect-video w-full place-items-center rounded-xl border-[1.5px] border-dashed p-4 text-center outline-none focus-visible:ring-3",
                dragging && "bg-muted text-foreground border-foreground",
              )}
            >
              <div>
                <Upload className="mx-auto size-5" />
                <b className="text-foreground mt-2 mb-1 block font-medium">
                  {t("showcase.uploadVideo")}
                </b>
                <span className="text-xs">{t("showcase.videoRequirements")}</span>
              </div>
            </button>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="video/*"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void pickVideo(file);
            }}
          />
        </FormField>

        <FormField
          label={t("showcase.prompt")}
          htmlFor="showcase-prompt"
          error={touched ? errors.prompt : undefined}
        >
          <div className="relative">
            <Textarea
              id="showcase-prompt"
              rows={3}
              value={prompt}
              aria-invalid={touched && !!errors.prompt}
              onChange={(event) => setPrompt(event.target.value)}
            />
            <WritingLight />
          </div>
          <span
            className={cn(
              "text-right text-xs tabular-nums",
              promptLength > PROMPT_MAX ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {promptLength} / {PROMPT_MAX}
          </span>
        </FormField>

        <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
          <FormField label={t("showcase.modelLabel")} htmlFor="showcase-model">
            <Input
              id="showcase-model"
              maxLength={40}
              placeholder={t("showcase.modelPlaceholder")}
              value={modelLabel}
              onChange={(event) => setModelLabel(event.target.value)}
            />
          </FormField>
          <FormField
            label={t("showcase.startAt")}
            htmlFor="showcase-start"
            error={touched ? errors.start : undefined}
          >
            <Input
              id="showcase-start"
              inputMode="decimal"
              className="tabular-nums"
              value={startSec}
              onBlur={() => {
                if (!errors.start && movie.current?.readyState) movie.current.currentTime = start;
              }}
              aria-invalid={touched && !!errors.start}
              onChange={(event) => setStartSec(event.target.value)}
            />
          </FormField>
        </div>

        <FormField label={t("showcase.cover")} error={touched ? errors.cover : undefined}>
          <div className="flex flex-wrap gap-2">
            {coverOptions.map((option) => (
              <label
                key={option.value}
                className="has-checked:border-foreground flex min-h-10 grow cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-sm"
              >
                <input
                  type="radio"
                  name="cover"
                  checked={coverMode === option.value}
                  onChange={() => setCoverMode(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
          {coverMode === "keep" && item?.poster_url && (
            <img
              src={item.poster_url}
              alt={t("showcase.currentCover")}
              className="bg-muted aspect-video w-40 rounded-lg object-cover"
            />
          )}
          {coverMode === "upload" && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => coverInput.current?.click()}
              >
                <ImagePlus />
                {coverFile ? t("showcase.chooseAgain") : t("showcase.chooseImage")}
              </Button>
              {coverFile && (
                <span className="text-muted-foreground min-w-0 truncate text-xs">
                  {coverFile.name}
                </span>
              )}
              <input
                ref={coverInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) setCoverFile(file);
                }}
              />
            </div>
          )}
        </FormField>

        <div className="flex items-center justify-between gap-4">
          <label htmlFor="showcase-enabled" className="text-sm font-medium">
            {t("showcase.enable")}
          </label>
          <Switch id="showcase-enabled" checked={enabled} onCheckedChange={setEnabled} />
        </div>
      </fieldset>
      {issue && (
        <Notice tone="danger" className="mx-4 w-auto shrink-0">
          {t(`showcase.${issue}`)}
        </Notice>
      )}
      <SheetFooter className="flex-row justify-end border-t px-5 py-3.5">
        <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
          {t("showcase.cancel")}
        </Button>
        <Button type="submit" disabled={saving || uploading}>
          {saving && <Loader2 className="motion-safe:animate-spin" />}
          {t("showcase.save")}
        </Button>
      </SheetFooter>
    </form>
  );
}
