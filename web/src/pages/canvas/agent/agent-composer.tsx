import { useTranslation } from "react-i18next";
import { useState, type Ref } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUp, Check, ChevronDown, Square } from "lucide-react";

import type { AgentMode, AgentModelDto } from "@/api/agent/type";
import { AGENT_MODES } from "@/constants/agent";
import { ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { CreditAmount } from "@/components/credit-mark";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ModelLogo } from "@/components/model-logo";
import { vendorOf } from "@/constants/vendors";
import { TAP } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useAgentSettings } from "@/store/agent-settings";
import type { AgentAttachments } from "@/hooks/use-agent-attachments";
import { attachmentBlockReason } from "@/utils/agent/attachments";
import type { RefNode } from "@/utils/agent/selection-refs";

import { AgentEditor, type AgentEditorHandle, type NodeOption } from "./agent-editor";
import { AttachPopover } from "./attach-popover";
import { AttachmentTray } from "./attachment-tray";
import { ContextChips, type ContextRef } from "./context-chips";
import { ContextRing } from "./context-ring";
import { ModelPopover } from "./model-popover";
import { SkillPopover } from "./skill-popover";
import { AGENT_BAR_BTN, AGENT_POP } from "./styles";

/** 底栏右侧显示当前 Agent 模型，长名称在空间不足时换行。 */
function AgentModelMenu({
  models,
  modelKey,
  busy,
}: {
  models: AgentModelDto[];
  modelKey: string;
  busy: boolean;
}) {
  const { t } = useTranslation("agent");
  const [open, setOpen] = useState(false);
  const patch = useAgentSettings((s) => s.patch);
  const current = models.find((m) => m.key === modelKey);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ChromeTooltip label={busy ? t("composer.locked") : (current?.name ?? t("composer.model"))}>
        <PopoverTrigger
          disabled={busy}
          aria-label={t("composer.model")}
          className={cn(
            AGENT_BAR_BTN,
            "h-auto min-h-8 min-w-0 shrink py-1 text-left whitespace-normal",
          )}
        >
          <ModelLogo
            modelKey={current?.key}
            vendor={current?.vendor}
            name={current?.name ?? ""}
            className="size-4 rounded-[5px]"
          />
          <span className="agent-model-name min-w-0 leading-tight wrap-anywhere">
            {current?.name ?? t("composer.unselected")}
          </span>
          <ChevronDown className="size-3.5 shrink-0" />
        </PopoverTrigger>
      </ChromeTooltip>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        className={cn(
          AGENT_POP,
          "w-[min(260px,calc(100vw-24px))] max-h-(--available-height) gap-0.5 p-1.5 motion-reduce:animate-none",
        )}
      >
        <p className="text-muted-foreground px-2.5 pt-1 pb-0.5 text-xs">{t("composer.model")}</p>
        <div
          role="radiogroup"
          aria-label={t("composer.model")}
          className="flex max-h-80 min-h-0 flex-col overflow-y-auto overscroll-contain"
        >
          {models.map((m) => (
            <button
              key={m.key}
              type="button"
              role="radio"
              aria-checked={m.key === modelKey}
              disabled={busy}
              onClick={() => {
                patch({ modelKey: m.key });
                setOpen(false);
              }}
              className="hover:bg-chrome-hover focus-visible:ring-node-ring/60 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] outline-none focus-visible:ring-2"
            >
              <ModelLogo modelKey={m.key} vendor={m.vendor} name={m.name} className="size-7" />
              <span className="min-w-0 flex-1">
                <span className="block wrap-anywhere">{m.name}</span>
                {vendorOf(m.vendor) && (
                  <span className="text-muted-foreground block truncate text-[11px]">
                    {vendorOf(m.vendor)?.name}
                  </span>
                )}
              </span>
              {!m.vision && (
                <span className="text-muted-foreground text-[11px]">{t("composer.noVision")}</span>
              )}
              {m.key === modelKey && <Check className="size-4" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** 选择下次提交的任务模式。正在生成时保持本轮模式，避免误导。 */
function ModeMenu({
  mode,
  disabled,
  onMode,
}: {
  mode: AgentMode;
  disabled: boolean;
  onMode: (mode: AgentMode) => void;
}) {
  const { t } = useTranslation("agent");
  const [open, setOpen] = useState(false);
  const current = AGENT_MODES.find((m) => m.value === mode) ?? AGENT_MODES[0];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ChromeTooltip label={current.hint} side="top">
        <PopoverTrigger
          aria-label={t("reader.mode")}
          disabled={disabled}
          className={cn(AGENT_BAR_BTN, "min-w-0 shrink gap-0.5 px-1")}
        >
          <span className="truncate">{current.label}</span>
          <ChevronDown className="size-3 shrink-0" />
        </PopoverTrigger>
      </ChromeTooltip>
      <PopoverContent
        side="top"
        align="start"
        className={cn(
          AGENT_POP,
          "agent-scroll w-[min(282px,calc(100vw-24px))] max-h-(--available-height) gap-1 p-2",
        )}
      >
        <div role="radiogroup" aria-label={t("reader.mode")}>
          {AGENT_MODES.map((item) => (
            <button
              key={item.value}
              role="radio"
              aria-checked={mode === item.value}
              type="button"
              disabled={disabled}
              onClick={() => {
                onMode(item.value);
                setOpen(false);
              }}
              className="hover:bg-chrome-hover flex w-full items-center gap-1 rounded-xl px-2.5 py-2 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{item.label}</span>
                <span className="text-muted-foreground block text-xs leading-5">{item.hint}</span>
              </span>
              {mode === item.value && <Check className="size-4" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** 输入区可按入口启用的工具。 */
export type ComposerFeatures = {
  /** 附件类型；"images" 只启用图片 */
  attachments?: boolean | "images";
  /** @ 引用节点（和选中节点占位） */
  mentions?: boolean;
  /** 插入生成模型 */
  models?: boolean;
  /** / 插入技能 */
  skills?: boolean;
};

/**
 * 输入区（设计稿 6.8、6.9）：编辑区（画布选中的节点在光标处先是浅色占位，激活输入框后变成行内引用）；
 * 底栏左侧 ＋ 附件、模式、插入模型、插入技能，右侧 Agent 模型、上下文环、发送。
 * 运行中：编辑区为空时发送键是「停止」，有内容时是「插话」。外层容器（大圆角、聚焦光晕）由浮窗给。
 */
export function AgentComposer({
  text,
  onTextChange,
  onSend,
  onStop,
  busy,
  sending,
  models,
  modelKey,
  context,
  callCredits,
  mode,
  onMode,
  selection,
  refNodes,
  editorRef,
  nodes,
  attachments,
  vision,
  features,
  placeholder,
  contextRefs,
  onRemoveContextRef,
}: {
  /** 编辑器里现在的消息文本 */
  text: string;
  onTextChange: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  /** Agent 正在运行（或在等你） */
  busy: boolean;
  /** 正在发出请求 */
  sending: boolean;
  /** 可选的 Agent 模型和当前选中的 */
  models: AgentModelDto[];
  modelKey: string;
  /** 当前会话的上下文用量和模型的上限（Token） */
  context: { tokens: number; window: number };
  /** 选中模型单次调用的预估胡萝卜，后台助手和价格未知时省略。 */
  callCredits?: number;
  mode?: AgentMode;
  onMode?: (mode: AgentMode) => void;
  /** 画布上选中的节点 id（含组）：输入框光标处显示浅色占位，激活输入框后变成引用 */
  selection: readonly string[];
  /** 解析选中节点标题用的列表（含组） */
  refNodes: readonly RefNode[];
  /** 编辑器的操作：面板用它预填文字，弹层用它插入 chip */
  editorRef: Ref<AgentEditorHandle>;
  /** 画布上能用 @ 引用的节点 */
  nodes: NodeOption[];
  /** 图片附件托盘：加图直接上传成素材，不进画布 */
  attachments: AgentAttachments;
  /** 当前模型能不能看图：不能看图时托盘里有图就不能发送 */
  vision: boolean;
  /** 哪些画布能力可用，缺省全部可用（画布现状） */
  features?: ComposerFeatures;
  /** 输入框的占位文字，缺省是画布 Agent 的 */
  placeholder?: string;
  /** 页面上下文引用（后台助手）：编辑区上方的可移除 chip；缺省没有 */
  contextRefs?: readonly ContextRef[];
  onRemoveContextRef?: (id: string) => void;
}) {
  const { t } = useTranslation("agent");
  const reduce = useReducedMotion();
  const canAttach = features?.attachments ?? true;
  const canMention = features?.mentions ?? true;
  const canPickModel = features?.models ?? true;
  const canSkill = features?.skills ?? true;
  const handle = editorRef as { current: AgentEditorHandle | null };
  const empty = !text.trim() && (!canAttach || attachments.items.length === 0);
  const stopMode = busy && empty;
  /** 托盘里的图片让发送不能点的原因（上传中、失败、模型不能看图）；停止不受影响 */
  const blocked = stopMode ? null : attachmentBlockReason(attachments.items, vision);
  const ready = !stopMode && !empty && !blocked && !sending;

  const sendLabel = stopMode
    ? t("composer.stop")
    : (blocked ?? t(busy ? "composer.steer" : "composer.send"));
  return (
    <div className="flex flex-col gap-1.5 p-2.5">
      {canAttach && (
        <AttachmentTray
          items={attachments.items}
          vision={vision}
          onRetry={attachments.retry}
          onRemove={attachments.remove}
        />
      )}
      {contextRefs && contextRefs.length > 0 && (
        <ContextChips refs={contextRefs} onRemove={onRemoveContextRef} />
      )}
      <AgentEditor
        handleRef={editorRef}
        initialText={text}
        nodes={canMention ? nodes : []}
        selection={canMention ? selection : []}
        refNodes={refNodes}
        placeholder={busy ? t("composer.busy") : (placeholder ?? t("composer.placeholder"))}
        onChange={onTextChange}
        onSubmit={() => !empty && !sending && !blocked && onSend()}
        onImages={canAttach ? attachments.add : undefined}
        mentions={canMention}
        skills={canSkill}
      />
      {/* 窄栏里让模型和发送按钮一起换行，避免把长模型名挤成竖排。 */}
      <div className={cn("flex min-w-0 flex-wrap items-center gap-0.5", mode && "agent-input-bar")}>
        {canAttach && (
          <>
            <AttachPopover
              onAttachDocuments={
                features?.attachments === "images" ? undefined : attachments.addDocuments
              }
              onAttachImages={attachments.add}
            />
            <span aria-hidden className="bg-foreground/8 mx-1 h-3.5 w-px shrink-0" />
          </>
        )}
        {mode && onMode && <ModeMenu mode={mode} disabled={busy || sending} onMode={onMode} />}
        {(canPickModel || canSkill) && (
          <div
            role="group"
            aria-label={t("composer.tools")}
            className="flex shrink-0 items-center gap-0.5"
          >
            {canPickModel && <ModelPopover onPick={(chip) => handle.current?.insertChip(chip)} />}
            {canSkill && <SkillPopover onPick={(chip) => handle.current?.insertChip(chip)} />}
          </div>
        )}
        <div
          className={cn(
            "ml-auto flex min-w-0 max-w-max grow basis-48 items-center gap-0.5",
            mode && "agent-model-area",
          )}
        >
          <AgentModelMenu models={models} modelKey={modelKey} busy={busy} />
          <ContextRing tokens={context.tokens} window={context.window} />
          {callCredits !== undefined && !stopMode && (
            <CreditAmount
              data-slot="agent-cost"
              title={t("composer.callEstimateHint", { count: callCredits })}
              aria-label={t("composer.callEstimateHint", { count: callCredits })}
              className="text-muted-foreground mx-1 text-xs font-medium whitespace-nowrap"
            >
              {t("composer.callEstimate", { count: callCredits })}
            </CreditAmount>
          )}
          <ChromeTooltip label={sendLabel} shortcut={stopMode ? "Esc" : "Enter"} side="top">
            <motion.button
              type="button"
              data-sending={sending || undefined}
              aria-label={sendLabel}
              disabled={!stopMode && (empty || sending || !!blocked)}
              whileTap={reduce ? undefined : TAP}
              onClick={stopMode ? onStop : onSend}
              className={cn(
                "focus-visible:ring-node-ring/60 ml-0.5 grid size-9 shrink-0 place-items-center rounded-full outline-none transition-[background-color,color,box-shadow] duration-120 focus-visible:ring-2",
                ready
                  ? "bg-foreground text-background hover:bg-foreground/90"
                  : stopMode
                    ? "bg-foreground/12 text-foreground hover:bg-foreground/16"
                    : "bg-foreground/10 text-muted-foreground cursor-not-allowed",
              )}
            >
              {stopMode ? (
                <Square className="size-3.5 fill-current" />
              ) : (
                <ArrowUp className="agent-send-arrow size-4.5" />
              )}
            </motion.button>
          </ChromeTooltip>
        </div>
      </div>
    </div>
  );
}
