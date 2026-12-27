import { WritingLight } from "@/components/miiqo/writing-light";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { motion } from "motion/react";
import { ArrowUp, ChevronDown, Loader2, RotateCcw, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { SubmitTarget } from "@/api/conversation/type";
import { getPreviewPrices } from "@/api/model";
import { CreditAmount } from "@/components/credit-mark";
import { ComposerRefs } from "@/components/home/composer-refs";
import { ModelMenu } from "@/components/home/composer-model";
import { ParamsPopover } from "@/components/home/composer-params";
import { QuickParams } from "@/components/miiqo/quick-params";
import { parseRatio } from "@/components/miiqo/options";
import { References, useReferences } from "@/components/miiqo/references";
import { useComposerSettings, useFileInput } from "@/components/miiqo/use-composer-settings";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CREATION_MODES } from "@/constants/creation";
import { useGeneration } from "@/hooks/use-generation";
import { TAP } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { quote, fanoutCount } from "@/utils/pricing/quote";
import { currentOp, priceSpecOf } from "@/utils/tasks/capabilities";

/** 挂载或切回标签页时刷新默认报价，登录后切回所选模型。 */
function useGuestPrices(guest: boolean) {
  const [prices, setPrices] = useState<Awaited<ReturnType<typeof getPreviewPrices>>>({});
  useEffect(() => {
    if (!guest) return;
    let request: AbortController | undefined;
    const refresh = () => {
      if (document.hidden) return;
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      void getPreviewPrices(signal)
        .then((next) => {
          if (!signal.aborted) setPrices(next);
        })
        .catch(() => {
          // 取价失败时隐藏数字，避免把未知价格显示成免费。
          if (!signal.aborted) setPrices({});
        });
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      request?.abort();
    };
  }, [guest]);
  return prices;
}

/** 输入框最多长到多高（px），再长就在框里滚动 */
const MAX_HEIGHT = 240;

/** 外部填充输入框后，描边闪一下的时长（毫秒） */
const FLASH_MS = 600;

/** 工具条按钮的公共样式：窄屏只留图标 */
const BAR_BUTTON =
  "text-foreground hover:bg-muted focus-visible:ring-ring/50 inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] outline-none focus-visible:ring-3 disabled:opacity-60";

/**
 * 创作页和对话页共用的输入卡片：左侧参考图，中间输入框，底部依次是模式、模型、参数、积分和发送。
 * 模式、模型、参数、草稿和参考图都在 useComposerStore 里，两个页面各渲一份也不会丢。
 * 发送一次提交一条生成记录（见 hooks/use-conversation-submit.ts）：
 * 发送键旁显示预估积分，余额不足、参考图没传完、提示词不合法时禁用并写明原因。
 * 首页允许先编辑草稿。访客提交时打开登录窗口，登录后确认模型和积分再发送。
 * @param placement page 是创作页里的大卡片；dock 是对话页贴在底部的那一份，菜单向上弹、输入框矮一点
 * @param target 记录提交到哪里：首页是 new（新建一段对话），对话页是当前对话
 */
export function Composer({
  placement = "page",
  target = "new",
  onLogin,
  covered = false,
}: {
  placement?: "page" | "dock";
  target?: SubmitTarget;
  onLogin?: () => void;
  covered?: boolean;
}) {
  const { t } = useTranslation("home");
  const guest = !!onLogin;
  const page = placement === "page";
  const generation = useGeneration(target, guest);
  const {
    mode,
    text,
    refs,
    sending,
    fillSeq,
    setMode,
    setText,
    setModel,
    setParam,
    available,
    models,
    status,
    model,
    params,
    refTools,
    state,
    generate,
  } = generation;
  const media = useReferences(generation, guest);
  const { settings, change } = useComposerSettings(generation, guest);
  const drag = useFileInput(page && !covered && !media.editor && !sending, media.add);
  const busy = sending || media.reading;
  const disabled = busy || (guest ? !text.trim() && refs.length === 0 : !state.canSend);
  const actionLabel = sending ? t("miiqo.generating") : t("miiqo.generate");
  const placeholder =
    mode === "audio"
      ? t("composer.placeholder")
      : mode === "video"
        ? t("miiqo.videoPrompt")
        : t("miiqo.imagePrompt");

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [flash, setFlash] = useState(false);
  /** 挂载时已有的填充次数：之前的填充不该让新挂上的输入卡片再聚焦、闪一次 */
  const seenFill = useRef(fillSeq);
  const current = CREATION_MODES.find((item) => item.id === mode) ?? CREATION_MODES[0];

  const previewPrices = useGuestPrices(guest);
  const pricing = guest ? previewPrices[mode] : model?.pricing;
  /** 空白时也给出默认规格的预估。可以提交时优先使用原有任务校验得到的合计。 */
  const estimate = () => {
    if (!pricing || sending) return undefined;
    if (state.creditsTotal > 0) return state.creditsTotal;
    const caps = model?.capabilities;
    const spec = priceSpecOf(caps, {
      ...params,
      op: currentOp(
        caps,
        params,
        refs.some((item) => item.kind === "image"),
      ),
      prompt: text.trim(),
      videos: refs.filter((item) => item.kind === "video"),
    });
    if (guest) spec.params = { duration: settings.duration, aspect_ratio: settings.ratio };
    return quote(pricing, caps, spec) * fanoutCount(caps, spec.params);
  };
  const total = page
    ? estimate()
    : model && state.creditsTotal > 0
      ? state.creditsTotal
      : undefined;
  const insufficient = total !== undefined && available !== null && total > available;
  const cost = total !== undefined && (
    <CreditAmount
      monochrome={page}
      title={
        available === null
          ? t("composer.creditsEstimate")
          : t("composer.creditsEstimateWithBalance", { available })
      }
      className={cn(
        "gap-1 text-[13px] whitespace-nowrap",
        page ? "mq-cost" : "mr-1 text-muted-foreground",
        insufficient && "text-destructive font-medium",
      )}
    >
      <span key={total}>{total}</span>
    </CreditAmount>
  );

  /** 输入框随内容长高，到 MAX_HEIGHT 为止 */
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (page && !text) return;
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [page, text]);

  /** 被外部填充：聚焦、光标放到末尾、描边闪一下 */
  useEffect(() => {
    if (fillSeq === seenFill.current) return;
    seenFill.current = fillSeq;
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    setFlash(true);
    const timer = window.setTimeout(() => setFlash(false), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [fillSeq]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (disabled) return;
    if (onLogin) onLogin();
    else generate();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.repeat)
      return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };

  /** 粘贴里有图片就当参考图，文字照常粘贴 */
  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData.files);
    if (files.length === 0) return;
    event.preventDefault();
    refTools.addFiles(files);
  };

  const handleDrop = (event: DragEvent<HTMLFormElement>) => {
    const files = Array.from(event.dataTransfer.files);
    if (files.length === 0) return;
    event.preventDefault();
    refTools.addFiles(files);
  };

  const menuSide = placement === "dock" ? "top" : "bottom";

  return (
    <form
      data-slot="composer"
      data-placement={placement}
      data-drag={drag}
      autoComplete="off"
      onSubmit={handleSubmit}
      onDragOver={(event) => event.dataTransfer.types.includes("Files") && event.preventDefault()}
      onDrop={page ? undefined : handleDrop}
      className={cn(
        "group/composer bg-card border-border relative grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 rounded-3xl border p-3 pt-4 pl-4 shadow-[0_1px_2px_oklch(0_0_0/0.04),0_18px_40px_-28px_oklch(0_0_0/0.35)] transition-[border-color,box-shadow] duration-180 md:p-3 md:pt-4.5 md:pl-4.5",
        "max-sm:gap-x-3 max-sm:p-3 max-sm:pt-3 max-sm:pl-3",
        "focus-within:border-foreground/25",
        flash && "ring-beam/30 ring-4",
      )}
    >
      {page ? (
        <References
          generation={generation}
          tools={media}
          guest={guest}
          ratio={parseRatio(settings.ratio) ?? 16 / 9}
        >
          {!guest && (
            <ComposerRefs
              refs={refs}
              caps={model?.capabilities}
              modelReady={!!model}
              onFiles={refTools.addFiles}
              onRetry={refTools.retry}
              onRemove={(id) => {
                const item = refs.find((entry) => entry.id === id);
                if (item) media.remove(item);
              }}
              onEdit={media.setEditor}
            />
          )}
        </References>
      ) : (
        <ComposerRefs
          refs={refs}
          caps={model?.capabilities}
          modelReady={!!model}
          onFiles={refTools.addFiles}
          onRetry={refTools.retry}
          onRemove={refTools.remove}
        />
      )}
      <div className="relative min-w-0">
        <WritingLight />
        <textarea
          data-miiqo-prompt={page ? true : undefined}
          placeholder={page ? placeholder : undefined}
          ref={textareaRef}
          value={text}
          rows={2}
          maxLength={generation.promptLimit}
          readOnly={sending}
          aria-label={t("composer.inputLabel")}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={page ? undefined : handlePaste}
          className={cn(
            "block w-full resize-none bg-transparent text-[15px] leading-[1.65] outline-none",
            page ? "min-h-15" : "min-h-14",
          )}
        />
        {!page && text.length === 0 && (
          <div
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute inset-x-0 top-0 text-[15px] leading-[1.65]"
          >
            {t("composer.placeholder")}
          </div>
        )}
      </div>

      <div
        className="col-span-full flex items-center gap-0.5"
        data-slot="composer-tools"
        data-guest={guest}
        data-mode={page ? mode : undefined}
      >
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={<motion.button type="button" whileTap={TAP} />}
            aria-label={t("composer.mode")}
            title={current.label}
            disabled={busy}
            className={cn(
              BAR_BUTTON,
              "group/mode text-beam shrink-0 font-medium whitespace-nowrap",
            )}
          >
            <current.icon className="size-4 shrink-0" />
            <span className={page ? "mq-mode-label" : "max-md:hidden"}>
              {page ? t(`miiqo.modes.${mode}`) : current.label}
            </span>
            <ChevronDown className="size-3.5 transition-transform duration-120 group-data-popup-open/mode:rotate-180" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side={menuSide} sideOffset={6} className="w-72">
            <DropdownMenuRadioGroup
              value={mode}
              onValueChange={(value) => setMode(value as typeof mode)}
            >
              {CREATION_MODES.map((item) => (
                <DropdownMenuRadioItem
                  key={item.id}
                  value={item.id}
                  className="items-start gap-2.5 rounded-[10px] py-2 pr-8 pl-2.5"
                >
                  <item.icon className="mt-0.5" />
                  <span className="grid gap-0.5">
                    <span className="text-[13.5px] font-medium">{item.label}</span>
                    <span className="text-muted-foreground text-xs leading-snug">{item.desc}</span>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {guest ? (
          <QuickParams mode={mode} settings={settings} disabled={busy} change={change} />
        ) : status === "error" && page ? (
          <button type="button" className={BAR_BUTTON} onClick={() => void generation.reload()}>
            <RotateCcw className="size-4" />
            <span className="truncate">{t("miiqo.loadError")}</span>
          </button>
        ) : (
          <ModelMenu
            models={models}
            status={status}
            value={model}
            onChange={(key) => setModel(mode, key)}
            side={menuSide}
          />
        )}
        {model && (
          <ParamsPopover
            model={model}
            params={params}
            refs={refs}
            onChange={(name, value) => setParam(model.key, name, value)}
            side={menuSide}
          />
        )}

        {!page && (
          <>
            <div className="flex-1" />
            {cost}
          </>
        )}
        <motion.button
          type="submit"
          whileTap={TAP}
          disabled={disabled}
          aria-label={page ? actionLabel : t("composer.submit")}
          aria-description={
            page && total !== undefined ? t("miiqo.cost", { count: total }) : undefined
          }
          aria-busy={sending || undefined}
          title={state.hint ?? t("composer.submitHint")}
          className="bg-foreground text-background focus-visible:ring-ring/50 disabled:bg-muted disabled:text-muted-foreground grid size-9 shrink-0 place-items-center rounded-full outline-none transition-colors duration-120 hover:opacity-90 focus-visible:ring-3 disabled:opacity-100"
        >
          {sending ? (
            <Loader2 className="size-4.5 motion-safe:animate-spin" />
          ) : page ? (
            <Sparkles className="size-4.5" />
          ) : (
            <ArrowUp className="size-4.5" />
          )}
          {page && <span className="truncate">{actionLabel}</span>}
          {page && cost}
        </motion.button>
      </div>

      {drag && <div className="mq-drop">{t("miiqo.drag")}</div>}
      <p
        role="status"
        aria-live="polite"
        className={cn(
          "col-span-full -mt-1 min-h-4 px-1 text-xs",
          state.hint
            ? state.tone === "bad"
              ? "text-destructive"
              : "text-amber-600 dark:text-amber-400"
            : "sr-only",
        )}
      >
        {state.hint ?? ""}
      </p>
    </form>
  );
}
