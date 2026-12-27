import type { ReactNode } from "react";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { useTranslation } from "react-i18next";
import { Crop, ImagePlus, LoaderCircle, Music, Plus, RotateCw, X } from "lucide-react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DialogSession } from "@/components/dialog-session";
import { Button } from "@/components/ui/button";
import { replaceImage, stageImage } from "@/hooks/use-composer-refs";
import type { useGeneration } from "@/hooks/use-generation";
import { useComposerStore } from "@/store/composer";
import type { ComposerRef } from "@/utils/conversation/submission";
import { acceptableRefKinds, refMax } from "@/utils/tasks/capabilities";

const imageTypes = ["image/png", "image/jpeg", "image/webp"];

/** 读取结束或编辑器丢弃预览时释放 URL，包括解码尚未结束就离开页面的情况。 */
async function readImage(file: File, signal: AbortSignal) {
  if (!imageTypes.includes(file.type)) throw new Error("Invalid image type");
  const image = new Image();
  const url = URL.createObjectURL(file);
  signal.addEventListener("abort", () => URL.revokeObjectURL(url), { once: true });
  image.src = url;
  await image.decode();
  return url;
}

async function cropImage(url: string, area: Area) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  const output = document.createElement("canvas");
  output.width = area.width;
  output.height = area.height;
  const context = output.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, area.width, area.height);
  return new Promise<File>((resolve, reject) => {
    output.toBlob((blob) => {
      if (!blob) reject(new Error("Cannot export image"));
      else resolve(new File([blob], "miiqo-crop.png", { type: blob.type }));
    }, "image/png");
  });
}

type Generation = ReturnType<typeof useGeneration>;

export function useReferences(generation: Generation, guest: boolean) {
  const { t } = useTranslation("home");
  const { model, refs, refTools, sending } = generation;
  const [reading, setReading] = useState(false);
  const [editor, setEditor] = useState<ComposerRef>();
  const read = useRef<AbortController | null>(null);
  const undo = useRef<{
    id: string | number;
    item: ComposerRef;
    index: number;
    file?: File;
  } | null>(null);

  useLayoutEffect(() => {
    /** 发送可能在同一轮渲染内失败，必须在开始发送时就让旧操作失效。 */
    const invalidate = () => {
      if (read.current) {
        read.current.abort();
        read.current = null;
        setReading(false);
      }
      if (undo.current) toast.dismiss(undo.current.id);
      undo.current = null;
    };
    const unsubscribe = useComposerStore.subscribe((state, previous) => {
      if (state.sending || state.refs !== previous.refs) invalidate();
    });
    return () => {
      unsubscribe();
      invalidate();
    };
  }, [guest]);
  const add = async (files: File[]) => {
    if (!files.length || sending) return;
    if (!guest) {
      if (!model) return toast.error(t("refs.noModel"));
      refTools.addFiles(files);
      return;
    }
    read.current?.abort();
    const current = new AbortController();
    read.current = current;
    setReading(true);
    try {
      await readImage(files[0], current.signal);
      if (!current.signal.aborted) stageImage(files[0], refs[0]);
    } catch {
      if (!current.signal.aborted) toast.error(t("miiqo.fileError"));
    } finally {
      current.abort();
      if (read.current === current) {
        read.current = null;
        setReading(false);
      }
    }
  };
  function remove(item: ComposerRef) {
    const store = useComposerStore.getState();
    const index = store.refs.indexOf(item);
    if (index < 0 || store.sending) return;
    const file = refTools.remove(item.id);
    setEditor(undefined);
    if (item.status !== "done" && item.status !== "local") return;

    /** 提示历史只保留操作 ID，撤销过期后即可释放原文件。 */
    const forget = () => {
      if (undo.current?.id === id) undo.current = null;
    };
    const id = toast(t("miiqo.removed"), {
      onDismiss: forget,
      onAutoClose: forget,
      action: {
        label: t("miiqo.undo"),
        onClick: () => {
          const removed = undo.current;
          if (!removed || removed.id !== id) return;
          if (removed.file) return stageImage(removed.file);
          const next = [...useComposerStore.getState().refs];
          next.splice(removed.index, 0, removed.item);
          useComposerStore.setState({ refs: next });
        },
      },
    });
    undo.current = { id, item, file, index };
  }
  return { reading, editor, setEditor, remove, add };
}

function Editor({
  item,
  ratio,
  generation,
  close,
  remove,
  lock,
}: {
  item: ComposerRef;
  ratio: number;
  generation: Generation;
  close: () => void;
  remove: () => void;
  lock: (v: boolean) => void;
}) {
  const { t } = useTranslation("home");
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area>();
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(item.url);
  const [pending, setPending] = useState(false);
  const [broken, setBroken] = useState(false);
  const preview = useRef<AbortController | null>(null);
  const task = useRef<AbortController | null>(null);
  function start() {
    const current = new AbortController();
    task.current = current;
    lock(true);
    setPending(true);
    return current;
  }
  function finish() {
    task.current = null;
    lock(false);
    setPending(false);
  }
  const center = () => {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
  };
  async function change(file: File) {
    if (task.current) return;
    const current = start();
    try {
      const src = await readImage(file, current.signal);
      if (current.signal.aborted) return;
      preview.current?.abort();
      preview.current = current;
      setArea(undefined);
      setBroken(false);
      setUrl(src);
      center();
    } catch {
      if (!current.signal.aborted) toast.error(t("miiqo.fileError"));
    } finally {
      if (!current.signal.aborted) finish();
      if (preview.current !== current) current.abort();
    }
  }
  /** 弹层通过 Portal 渲染，捕获文件事件后拦住向创作页的冒泡。 */
  const receive = useEffectEvent((event: ClipboardEvent | DragEvent) => {
    const data = "clipboardData" in event ? event.clipboardData : event.dataTransfer;
    if (!data) return;
    if (event.type === "dragover" ? !data.types.includes("Files") : !data.files.length) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.type === "dragover") return;
    const image = Array.from(data.files).find((file) => imageTypes.includes(file.type));
    void change(image ?? data.files[0]);
  });
  useLayoutEffect(() => {
    window.addEventListener("paste", receive, true);
    window.addEventListener("dragover", receive, true);
    window.addEventListener("drop", receive, true);
    return () => {
      window.removeEventListener("paste", receive, true);
      window.removeEventListener("dragover", receive, true);
      window.removeEventListener("drop", receive, true);
      task.current?.abort();
      preview.current?.abort();
    };
  }, []);
  async function apply() {
    if (!url || !area || task.current) return;
    const { signal } = start();
    try {
      const file = await cropImage(url, area);
      if (signal.aborted) return;
      if (item.status === "local") stageImage(file, item);
      else if (!generation.model || !(await replaceImage(generation.model, item, file, signal)))
        return;
      if (!signal.aborted) close();
    } catch {
      if (!signal.aborted) toast.error(t("miiqo.fileError"));
    } finally {
      if (!signal.aborted) finish();
    }
  }
  return (
    <>
      <DialogTitle>{t("miiqo.edit")}</DialogTitle>
      <div className="relative h-[min(49dvh,420px)] overflow-hidden rounded-xl bg-slate-950">
        {broken ? (
          <p role="alert" className="grid size-full place-items-center text-white">
            {t("miiqo.fileError")}
          </p>
        ) : (
          <Cropper
            image={url}
            crop={crop}
            zoom={zoom}
            aspect={ratio}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_, pixels) => setArea(pixels)}
            mediaProps={{ onError: () => setBroken(true) }}
            cropperProps={{ "aria-label": t("miiqo.crop") }}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">{t("miiqo.crop")}</span>
        <input
          type="range"
          className="min-w-20 flex-1"
          aria-label={t("miiqo.zoom")}
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        />
      </div>
      <input
        type="file"
        hidden
        ref={input}
        accept={imageTypes.join(",")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void change(file);
        }}
      />
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() => input.current?.click()}
        >
          {t("miiqo.replace")}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={remove}>
          {t("miiqo.remove")}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={center}>
          {t("miiqo.center")}
        </Button>
        <Button
          type="button"
          className="ml-auto"
          disabled={pending || !area || broken}
          onClick={apply}
        >
          {pending && <LoaderCircle className="animate-spin" />}
          {t("miiqo.apply")}
        </Button>
      </div>
    </>
  );
}

export function References({
  children,
  generation,
  tools,
  guest,
  ratio,
}: {
  generation: Generation;
  tools: ReturnType<typeof useReferences>;
  guest: boolean;
  ratio: number;
  children?: ReactNode;
}) {
  const { t } = useTranslation("home");
  const { refs, refTools, sending, model } = generation;
  const { reading, editor, add, setEditor, remove } = tools;
  const input = useRef<HTMLInputElement>(null);
  const [locked, setLocked] = useState(false);
  const caps = model?.capabilities;
  const accepted = acceptableRefKinds(caps);
  const full = accepted.every(
    (kind) => refs.filter((item) => item.kind === kind).length >= refMax(caps, kind),
  );
  const disabled = sending || reading;
  const close = () => setEditor(undefined);
  return (
    <>
      {children || (
        <div className="mq-refs">
          <input
            hidden
            type="file"
            ref={input}
            multiple={!guest}
            accept={guest ? imageTypes.join(",") : accepted.map((kind) => kind + "/*").join(",")}
            onChange={(event) => {
              void add(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = "";
            }}
          />
          {refs.map((item) => {
            const editable =
              item.kind === "image" &&
              !!item.url &&
              (item.status === "done" || item.status === "local");
            const failed = item.status === "error";
            const wait = item.status === "uploading" || reading;
            return (
              <div key={item.id} className="mq-asset">
                <button
                  type="button"
                  className="mq-tile"
                  aria-label={failed ? t("refs.retry") : editable ? t("miiqo.slot") : item.name}
                  title={item.name}
                  disabled={disabled || (!editable && !failed)}
                  onClick={() => (failed ? refTools.retry(item.id) : setEditor(item))}
                >
                  {item.kind === "audio" ? (
                    <Music />
                  ) : item.kind === "video" ? (
                    <video muted preload="metadata" src={item.url} playsInline />
                  ) : (
                    <img src={item.url} alt={item.name} />
                  )}
                  {wait ? (
                    <span>
                      <LoaderCircle className="animate-spin" />
                    </span>
                  ) : failed ? (
                    <span>
                      <RotateCw />
                      {t("refs.retry")}
                    </span>
                  ) : editable ? (
                    <Crop />
                  ) : null}
                </button>
                <button
                  type="button"
                  className="mq-remove"
                  disabled={disabled}
                  aria-label={t("refs.remove", { name: item.name })}
                  onClick={() => remove(item)}
                >
                  <X />
                </button>
              </div>
            );
          })}
          {(!refs.length || (!guest && !full)) && (
            <button
              type="button"
              className="mq-upload"
              aria-label={t("miiqo.add")}
              aria-busy={reading}
              title={
                guest
                  ? t("miiqo.addHint")
                  : !model
                    ? t("refs.noModel")
                    : !accepted.length
                      ? t("refs.unsupportedAll")
                      : t("miiqo.add")
              }
              disabled={disabled || (!guest && full)}
              onClick={() => input.current?.click()}
            >
              {reading ? (
                <LoaderCircle className="animate-spin" />
              ) : refs.length ? (
                <Plus />
              ) : (
                <ImagePlus />
              )}
              {refs.length === 0 && (
                <span>
                  {reading
                    ? t("miiqo.read")
                    : guest || (accepted.length === 1 && accepted[0] === "image")
                      ? t("miiqo.reference")
                      : t("miiqo.media")}
                </span>
              )}
            </button>
          )}
        </div>
      )}
      <Dialog
        open={!!editor}
        onOpenChange={(v) => {
          if (!v && !locked) close();
        }}
      >
        <DialogContent
          aria-describedby={undefined}
          className="mq-dialog max-h-[94dvh] overflow-y-auto sm:max-w-2xl"
        >
          <DialogSession open={!!editor}>
            {editor && (
              <Editor
                item={editor}
                ratio={ratio}
                generation={generation}
                close={close}
                lock={setLocked}
                remove={() => remove(editor)}
              />
            )}
          </DialogSession>
        </DialogContent>
      </Dialog>
    </>
  );
}
