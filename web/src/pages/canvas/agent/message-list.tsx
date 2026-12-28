import { useEffect, useState, type Ref, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowDown,
  Check,
  ChevronRight,
  CircleStop,
  Copy,
  Layers,
  Play,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";

import { ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { Button } from "@/components/ui/button";
import type { AgentAskPayload, AgentMode } from "@/api/agent/type";
import { runStatusText } from "@/constants/agent";
import type { AgentController } from "@/hooks/use-agent-controller";
import { DURATION, EASE_OUT, SPRING } from "@/lib/motion";
import { ModelLogo } from "@/components/model-logo";
import { cn } from "@/lib/utils";
import { describePageContext } from "@/utils/admin/assistant/page-context";
import { parseMessage } from "@/utils/agent/chips";
import { contextUsage, formatTokens } from "@/utils/agent/context-usage";
import { trackHistoryKeys } from "@/utils/agent/message-scroll";
import { withRunFooters, type FlowEntry } from "@/utils/agent/run-footer";
import type { TimelineItem } from "@/utils/agent/timeline";

/** 还在排队、没被读到的插话 */
const isQueued = (item: TimelineItem) => item.type === "user" && item.queued === "waiting";

import { ActivityGroup } from "./activity-group";
import type { RefNode } from "@/utils/agent/selection-refs";

import type { NodeOption } from "./agent-editor";
import { SelectionRefs } from "./selection-refs";
import { ApprovalRow } from "./approval-row";
import { directorForm } from "./director-form";
import { InfoCard } from "./info-card";
import { ContextChips } from "./context-chips";
import { Markdown } from "./markdown";
import { MessageAttachments } from "./message-attachments";
import { RunFeedback } from "./run-feedback";
import { ChangesPanel, ChangesPill, useRunChanges } from "./run-summary";
import { ShimmerText } from "./shimmer-text";
import { StatusLine } from "./status-line";

import { splitQuote, type AgentQuote } from "@/utils/agent/reader";
import type { ReadingSettings } from "@/store/agent-settings";
import { ReplyBody, SelectionTools, QuoteLine, type ReaderActions } from "./reply-reader";
import {
  useConversationScroll,
  type ReadingHandle,
  type ReadingPositions,
} from "./use-conversation-scroll";

/** 同轮里可能有多次试拍。只关联当前提问之前最近的一张双行卡。 */
function activeTrialCard({ pending, timeline }: AgentController) {
  if (
    pending?.kind !== "ask" ||
    pending.status !== "pending" ||
    directorForm(pending.payload as AgentAskPayload) !== "trial"
  )
    return;
  const end = timeline.findIndex(
    (item) => item.type === "approval" && item.approvalId === pending.id,
  );
  for (let i = end - 1; i >= 0; i--) {
    const item = timeline[i];
    if (item.type === "approval") break;
    if (item.type !== "card" || item.runId !== pending.run_id) continue;
    const { card } = item;
    if (
      card.kind === "summary" &&
      card.rows.length === 2 &&
      card.rows[0].label === "A" &&
      card.rows[1].label === "B"
    )
      return item.key;
    break;
  }
}

/** 离顶部不到这么远就去加载更早的一页：趁用户还没滚到头，翻上去时内容已经在了 */
const LOAD_MORE_PX = 160;

const CHIP_TONE = {
  node: "bg-foreground/7",
  model: "bg-status-running/20",
  skill: "bg-preset/20",
  asset: "bg-foreground/7",
} as const;

/** 消息里的行内 chip：按种类上底色 */
export function MessageText({ text }: { text: string }) {
  return (
    <>
      {parseMessage(text).map((part, i) =>
        part.kind === "text" ? (
          <span key={i}>{part.text}</span>
        ) : (
          <span
            key={i}
            className={cn(
              "ring-chrome-border mx-0.5 inline-flex h-5 max-w-40 items-center rounded-md px-1.5 align-middle text-xs ring-1",
              CHIP_TONE[part.chip.type],
            )}
            title={`${part.chip.type}:${part.chip.id}`}
          >
            {part.chip.type === "model" && (
              <ModelLogo
                modelKey={part.chip.id}
                name={part.chip.name}
                className="mr-1 size-4 rounded-[5px]"
              />
            )}
            <span className="truncate">{part.chip.name}</span>
          </span>
        ),
      )}
    </>
  );
}

/**
 * 消息流：实时新增的消息淡入上浮，历史（首次加载、往上翻补来的）和流式更新不播动画。
 * 挂载时历史已经加载好，首次布局前就停在底部；往上翻到快到顶时加载更早一页，补完后视线停在原来看的那条上。
 * 贴着底部时自动跟随（内容高度变化也跟，比如卡片展开、图片加载）；用户往上翻看时不打扰，有新内容就出现「回到底部」。
 * 末尾是状态行：运行中唯一的实时指示；还没被 Agent 读到的插话排在状态行下面（虚线气泡），读到时飞进时间线。
 */
export function MessageList({
  ctl,
  showThinking,
  nodes,
  refNodes,
  onScrolled,
  reading,
  positions,
  onQuote,
  onPrompt,
  readerRef,
}: {
  reading?: ReadingSettings;
  positions?: ReadingPositions;
  onQuote?: (quote: AgentQuote) => void;
  onPrompt?: (text: string, mode?: AgentMode) => void;
  readerRef?: Ref<ReadingHandle>;
  ctl: AgentController;
  showThinking: boolean;
  /** 画布上现有的节点：改动摘要取名字 */
  nodes: NodeOption[];
  /** 消息里「引用了哪些节点」解析标题用：含组（输入框里 @ 的候选不含组） */
  refNodes: RefNode[];
  /** 滚离顶部与否：顶栏据此显示分隔线 */
  onScrolled: (scrolled: boolean) => void;
}) {
  const { t } = useTranslation("agent");
  const { scroller, content, progress, onScroll, jump, locate, showJump, caption } =
    useConversationScroll(ctl.timeline, reading, positions, ctl.draftKey, readerRef);
  const reader =
    reading && onQuote && onPrompt ? { cite: onQuote, locate, prompt: onPrompt } : undefined;
  /** 历史项的 key：不播入场；首次渲染时已有的、往前补来的都算。渲染期派生：补来的页和新增的消息在同一次渲染里分清 */
  const keys = ctl.timeline.map((item) => item.key);
  const [history, setHistory] = useState(() => trackHistoryKeys(null, keys));
  const historyKeys = trackHistoryKeys(history, keys);
  if (historyKeys.size !== history.size) setHistory(historyKeys);
  const reduce = useReducedMotion();
  /** 排队中的插话在输入框顶部的托盘里（steer-tray），消息流只画其余的 */
  const body = ctl.timeline.filter((item) => !isQueued(item));
  /** 每轮的改动摘要和反馈合成回答下面的一行底栏 */
  const entries = withRunFooters(body);
  const trialCard = reader && activeTrialCard(ctl);
  /** 最后一轮的底栏常显复制和评价，历史轮悬停才出现 */
  const lastFooterKey = entries.findLast((e) => e.kind === "footer")?.key;
  const tail = entries.at(-1);
  const suggest =
    reader &&
    !reading?.focusReading &&
    !ctl.busy &&
    !ctl.sending &&
    tail?.kind === "footer" &&
    tail.copyText &&
    ctl.state.runs?.[tail.runId]?.status === "succeeded";
  const next =
    ctl.currentMode === "script"
      ? (["storyboardNext", "followShots"] as const)
      : ctl.currentMode === "storyboard"
        ? (["pickPrompt", "followPrompt"] as const)
        : (["followSummary", "followNext"] as const);

  // 快到顶了就取更早的一页；内容还不够一屏（滚不动）时也要取，直到铺满或没有更早的
  const canLoadOlder = ctl.hasMoreOlder && !ctl.loadingOlder && !ctl.olderFailed;
  useEffect(() => {
    const el = scroller.current;
    if (el && canLoadOlder && el.scrollTop < LOAD_MORE_PX) ctl.loadOlder();
  });
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {reader && (
        <>
          <div
            ref={progress}
            aria-hidden
            className="bg-foreground/40 pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 origin-left"
            style={{ transform: "scaleX(0)" }}
          />
          <SelectionTools viewport={scroller} onQuote={reader.cite} />
        </>
      )}
      <div
        data-agent-list=""
        data-reading-size={reading?.textSize}
        data-reading-spacing={reading?.spacing}
        ref={scroller}
        className="agent-fade-y min-h-0 flex-1 [overflow-anchor:none] overflow-y-auto"
        onScroll={(e) => {
          const el = e.currentTarget;
          onScroll();
          onScrolled(el.scrollTop > 4);
          if (canLoadOlder && el.scrollTop < LOAD_MORE_PX) ctl.loadOlder();
        }}
      >
        <div
          ref={content}
          className={cn("relative flex flex-col gap-3 px-4 pt-3 pb-2", reader && "gap-4 pt-4 pb-4")}
        >
          {entries.map((entry) => {
            if (entry.kind === "item") {
              const { item } = entry;
              if (item.type === "assistant" && item.streaming && !item.text) return null;
              if (
                reading?.focusReading &&
                item.type === "activity" &&
                item.status === "done" &&
                !item.errors
              )
                return null;
            }
            if (reading?.focusReading && entry.kind === "footer" && !entry.summary) return null;
            const fresh =
              !historyKeys.has(entry.key) &&
              !reduce &&
              // 插话是从下面的队列飞进时间线的（共享 layoutId），不再叠一层淡入
              !(entry.kind === "item" && entry.item.type === "user" && entry.item.steerId);
            return (
              <motion.div
                key={entry.key}
                data-entry={entry.key}
                // 底栏接在状态行刚退场的位置：只淡入、不位移，回答结束时不再有东西上下跳
                initial={
                  fresh ? (entry.kind === "footer" ? { opacity: 0 } : { opacity: 0, y: 6 }) : false
                }
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: DURATION.base, ease: EASE_OUT }}
              >
                {entry.kind === "footer" ? (
                  <RunFooter
                    entry={entry}
                    ctl={ctl}
                    nodes={nodes}
                    quiet={entry.key !== lastFooterKey}
                    reader={reader}
                  />
                ) : (
                  <Item
                    item={entry.item}
                    copied={entry.copied}
                    activePair={entry.key === trialCard}
                    ctl={ctl}
                    showThinking={showThinking && !reading?.focusReading}
                    reader={reader}
                    refNodes={refNodes}
                  />
                )}
              </motion.div>
            );
          })}
          {suggest && (
            <button
              type="button"
              className="hover:bg-chrome-hover text-muted-foreground hover:text-foreground ring-chrome-border focus-visible:ring-node-ring/60 flex min-h-9 items-center gap-1 self-start rounded-full px-3 text-xs ring-1 outline-none focus-visible:ring-2"
              onClick={() =>
                reader.prompt(
                  t(`growth.${next[1]}`),
                  ctl.currentMode === "script"
                    ? "storyboard"
                    : ctl.currentMode === "storyboard"
                      ? "prompt"
                      : undefined,
                )
              }
            >
              <Sparkles aria-hidden className="size-3.5" />
              {t(`growth.${next[0]}`)}
            </button>
          )}
          {/* popLayout：状态行退场时不再占位，上面的底栏直接接在它的位置，内容高度不会先多后少 */}
          <AnimatePresence mode="popLayout">
            {ctl.statusLine && <StatusLine key={ctl.statusLine.runId} line={ctl.statusLine} />}
          </AnimatePresence>
        </div>
      </div>
      {/* 顶部的加载提示悬浮在列表上，不占文档流：出现和消失都不会让内容位移 */}
      <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center">
        <AnimatePresence>
          {(ctl.loadingOlder || ctl.olderFailed) && (
            <motion.div
              key={ctl.olderFailed ? "failed" : "loading"}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: DURATION.exit } }}
              transition={{ duration: DURATION.base, ease: EASE_OUT }}
              className="agent-raised bg-popover text-muted-foreground pointer-events-auto flex h-7 items-center rounded-full px-3 text-[12px]"
            >
              {ctl.olderFailed ? (
                <button
                  type="button"
                  onClick={ctl.reload}
                  className="hover:text-foreground focus-visible:ring-node-ring/60 rounded-full outline-none focus-visible:ring-2"
                >
                  加载失败，点击重试
                </button>
              ) : (
                <ShimmerText>加载更早的消息…</ShimmerText>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {showJump && (
          <motion.button
            type="button"
            aria-label={caption || t("reader.bottom")}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={
              reduce
                ? { opacity: 0, transition: { duration: DURATION.fast * 0.7 } }
                : { opacity: 0, scale: 0.9, transition: { duration: DURATION.fast * 0.7 } }
            }
            transition={{ duration: DURATION.fast, ease: EASE_OUT }}
            onClick={jump}
            className={cn(
              "agent-raised bg-popover text-muted-foreground hover:text-foreground focus-visible:ring-node-ring/60 absolute bottom-2 left-1/2 z-10 flex h-8 -translate-x-1/2 items-center justify-center gap-1 rounded-full text-xs outline-none focus-visible:ring-2",
              caption ? "px-3" : "w-8",
            )}
          >
            <ArrowDown className="size-3.5" />
            {caption}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

/** 一轮回答下面的底栏：改动胶囊 + 复制 + 评价，改动明细在下方展开 */
function RunFooter({
  reader,
  entry,
  ctl,
  nodes,
  quiet,
}: {
  entry: Extract<FlowEntry, { kind: "footer" }>;
  ctl: AgentController;
  nodes: NodeOption[];
  quiet: boolean;
  reader?: ReaderActions;
}) {
  if (!entry.summary)
    return (
      <RunFeedback
        runId={entry.runId}
        ctl={ctl}
        copyText={entry.copyText}
        sourceSeq={entry.sourceSeq}
        quiet={quiet}
        reader={reader}
      />
    );
  return (
    <RunFooterWithChanges
      reader={reader}
      entry={entry}
      summary={entry.summary}
      ctl={ctl}
      nodes={nodes}
      quiet={quiet}
    />
  );
}

function RunFooterWithChanges({
  reader,
  entry,
  summary,
  ctl,
  nodes,
  quiet,
}: {
  entry: Extract<FlowEntry, { kind: "footer" }>;
  summary: Extract<TimelineItem, { type: "run-summary" }>;
  ctl: AgentController;
  nodes: NodeOption[];
  quiet: boolean;
  reader?: ReaderActions;
}) {
  const changes = useRunChanges(summary, ctl, nodes);
  return (
    <RunFeedback
      runId={entry.runId}
      ctl={ctl}
      copyText={entry.copyText}
      sourceSeq={entry.sourceSeq}
      quiet={quiet}
      reader={reader}
      leading={<ChangesPill changes={changes} />}
      below={<ChangesPanel changes={changes} />}
    />
  );
}

function UserBubble({
  text,
  reader,
  nested = false,
}: {
  text: string;
  reader?: ReaderActions;
  nested?: boolean;
}) {
  const parsed = reader && splitQuote(text);
  const body = <MessageText text={parsed?.body ?? text} />;
  return (
    <>
      {parsed && reader && (
        <QuoteLine quote={parsed.quote} onLocate={() => reader.locate(parsed.quote)} />
      )}
      {nested ? (
        body
      ) : (
        <div
          data-reader-bubble=""
          data-slot="agent-user-message"
          className="agent-inset bg-foreground/7 max-w-[88%] rounded-2xl rounded-br-sm px-3 py-2 text-[13.5px] leading-[1.7] break-words whitespace-pre-wrap"
        >
          {body}
        </div>
      )}
    </>
  );
}

function MessagePageContext({ context }: { context: Parameters<typeof describePageContext>[0] }) {
  useTranslation("admin");
  return <ContextChips refs={describePageContext(context)} />;
}

function Item({
  activePair,
  reader,
  item,
  copied,
  ctl,
  showThinking,
  refNodes,
}: {
  item: TimelineItem;
  reader?: ReaderActions;
  activePair: boolean;
  /** 这段回答的复制在底栏上 */
  copied: boolean;
  ctl: AgentController;
  showThinking: boolean;
  refNodes: RefNode[];
}) {
  switch (item.type) {
    case "user":
      if (item.steerId) return <Steer item={item} ctl={ctl} reader={reader} />;
      return (
        <div className="flex flex-col items-end gap-1">
          {item.steer && <span className="text-muted-foreground text-[11px]">插话</span>}
          <SelectionRefs ids={item.selection} nodes={refNodes} />
          {item.pageContext && <MessagePageContext context={item.pageContext} />}
          <MessageAttachments items={item.attachments} />
          <UserBubble text={item.text} reader={reader} />
        </div>
      );
    case "assistant":
      return (
        <Assistant item={item} showThinking={showThinking} copied={copied} creative={!!reader} />
      );
    case "activity":
      return <ActivityGroup item={item} />;
    case "approval":
      return <ApprovalRow approvalId={item.approvalId} ctl={ctl} creative={!!reader} />;
    case "card":
      return <InfoCard card={item.card} scope={ctl.scope} activePair={activePair} />;
    case "status":
      return <StatusCard item={item} ctl={ctl} onPrompt={reader?.prompt} />;
    case "compaction":
      return <CompactionDivider item={item} window={ctl.context.window} />;
    case "settled":
      return <SettledDivider text={item.text} />;
    case "plan-done":
      return (
        <p className="text-muted-foreground flex items-center gap-2 text-[13px]">
          <Check className="text-status-success size-3.5" />
          计划已完成（{item.total} 步）
        </p>
      );
    // 改动摘要和反馈由 withRunFooters 合成底栏（RunFooter），不会单独走到这里
    case "run-summary":
    case "run-feedback":
      return null;
  }
}

/**
 * 唤醒分隔条：后台等待的生成全部结束，系统自动让 Agent 继续。居中的一条淡线加一句话，和压缩分隔行同一风格；
 * 它不是用户消息，也不代表你批准了什么，所以不用气泡。
 */
function SettledDivider({ text }: { text: string }) {
  return (
    <div
      role="separator"
      aria-label={text}
      className="text-muted-foreground flex items-center gap-2.5 text-[11.5px]"
    >
      <span className="bg-foreground/12 h-px flex-1" />
      <span className="bg-beam/12 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 whitespace-nowrap">
        <Sparkles className="size-3" />
        {text}
      </span>
      <span className="bg-foreground/12 h-px flex-1" />
    </div>
  );
}

/**
 * 自动压缩的分隔行：一条淡淡的线加一句话，不抢正文。成功时写「整理前 → 整理后」的占用（整理后要等下一次模型调用的用量到了才有，
 * 之前写「…」），失败时琥珀色，说清楚这一轮不再自动整理。悬停或聚焦弹出说明：聊天记录没有变，变的是 Agent 读到的上下文。
 */
function CompactionDivider({
  item,
  window,
}: {
  item: Extract<TimelineItem, { type: "compaction" }>;
  window: number;
}) {
  /** 窗口大小已知用百分比，否则用 Token 数 */
  const fmt = (tokens: number) =>
    window > 0 ? `${contextUsage(tokens, window).percent}%` : formatTokens(tokens);
  const afterText = item.after === null ? "…" : fmt(item.after);
  return (
    <ChromeTooltip
      label={
        <span className="block max-w-65 text-[12px] leading-relaxed">
          {item.failed
            ? "这次没能把较早的对话整理成摘要（比如模型暂时不可用）。这一轮不会再自动整理，对话继续变长可能很快到上限；可以新开一个对话接着做。"
            : "聊天记录没有变：上面的消息都还在。只是 Agent 读到的上下文里，较早的部分换成了一份摘要（要点、已完成的事、节点和任务信息都保留）。"}
        </span>
      }
    >
      <div
        role="separator"
        tabIndex={0}
        aria-label={item.failed ? "较早的对话没能整理" : "已整理较早的对话"}
        className={cn(
          "text-muted-foreground focus-visible:ring-node-ring/60 flex items-center gap-2.5 rounded-md text-[11.5px] outline-none focus-visible:ring-2",
          item.failed && "text-status-warning",
        )}
      >
        <span
          className={cn("h-px flex-1", item.failed ? "bg-status-warning/45" : "bg-foreground/12")}
        />
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          {item.failed ? <TriangleAlert className="size-3.25" /> : <Layers className="size-3.25" />}
          {item.failed ? (
            "较早的对话没能整理 · 这一轮不再自动整理，建议新开对话"
          ) : (
            <>
              已整理较早的对话 · 上下文 <span className="tabular-nums">{fmt(item.before)}</span> →{" "}
              <motion.span
                key={afterText}
                initial={item.after === null ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: DURATION.fast }}
                className="tabular-nums"
              >
                {afterText}
              </motion.span>
            </>
          )}
        </span>
        <span
          className={cn("h-px flex-1", item.failed ? "bg-status-warning/45" : "bg-foreground/12")}
        />
      </div>
    </ChromeTooltip>
  );
}

/**
 * 读到之后的插话就是一个普通的实线气泡，不再单独标「插话」；
 * 运行结束也没读到的是琥珀色虚线，用户还没发新消息时给「作为新消息发送」。排队中的在输入框顶部（steer-tray）。
 */
function Steer({
  reader,
  item,
  ctl,
}: {
  reader?: ReaderActions;
  item: Extract<TimelineItem, { type: "user" }>;
  ctl: AgentController;
}) {
  const reduce = useReducedMotion();
  const missed = item.queued === "missed";
  return (
    <div className="flex flex-col items-end gap-1">
      {missed && (
        <span className="text-status-warning flex min-h-4 items-center gap-1 text-[11px]">
          <TriangleAlert className="size-3" />
          运行已结束，这条没有被读取
          {item.resendable && !ctl.busy && (
            <>
              {" · "}
              <button
                type="button"
                onClick={() =>
                  void ctl.send(
                    item.text,
                    item.attachments.map((a) => ({ asset_id: a.asset_id })),
                  )
                }
                className="text-foreground decoration-foreground/35 hover:decoration-foreground focus-visible:ring-node-ring/60 rounded-sm underline underline-offset-3 outline-none focus-visible:ring-2"
              >
                作为新消息发送
              </button>
            </>
          )}
        </span>
      )}
      <MessageAttachments items={item.attachments} />
      <motion.div
        layoutId={reduce ? undefined : `steer-${item.key}`}
        transition={SPRING}
        className={cn(
          "max-w-[88%] rounded-2xl rounded-br-sm px-3 py-2 text-[13.5px] leading-[1.7] break-words whitespace-pre-wrap",
          missed &&
            "border-status-warning/70 bg-status-warning/8 border border-dashed px-[11px] py-[7px]",
          !missed && "agent-inset bg-foreground/7",
        )}
      >
        <UserBubble reader={reader} text={item.text} nested />
      </motion.div>
    </div>
  );
}

/**
 * 助手的回复：正文不加气泡。思考标签在正文上方：流式中是不可点的流光「思考中」，结束后原地变成可展开的「› 已思考」；
 * 悬停或聚焦时右下角浮出复制（不占布局高度）。
 */
export function Assistant({
  creative = false,
  item,
  showThinking,
  copied,
}: {
  creative?: boolean;
  item: Extract<TimelineItem, { type: "assistant" }>;
  showThinking: boolean;
  /** 复制按钮在这一轮的底栏上，这里不再重复 */
  copied: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="group/msg relative flex flex-col gap-1">
      {/* 思考标签从流式阶段就在正文上方：结束时只是「思考中」变「已思考」，不会再插进一行把正文往下推 */}
      {showThinking && item.thinking && item.streaming && (
        <div className="text-muted-foreground text-[13px]">
          <span className="-ml-2 inline-flex items-center gap-1.5 px-2 py-0.5">
            <ChevronRight aria-hidden className="size-3.5 opacity-0" />
            <ShimmerText>思考中</ShimmerText>
          </span>
        </div>
      )}
      {showThinking && item.thinking && !item.streaming && (
        <div className="text-muted-foreground text-[13px]">
          <button
            type="button"
            aria-expanded={open}
            className="hover:bg-chrome-hover hover:text-foreground focus-visible:ring-node-ring/60 -ml-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 outline-none transition-colors duration-120 focus-visible:ring-2"
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronRight
              className={cn("size-3.5 transition-transform duration-120", open && "rotate-90")}
            />
            已思考
          </button>
          {open && (
            <p className="border-foreground/10 mt-1 ml-1.5 border-l pl-3 text-xs leading-relaxed break-words whitespace-pre-wrap">
              {item.thinking}
            </p>
          )}
        </div>
      )}
      {item.text &&
        (creative ? (
          <ReplyBody text={item.text} seq={item.seq} streaming={item.streaming} />
        ) : (
          <div className="text-foreground/92 text-[13.5px] leading-[1.7] break-words">
            <Markdown text={item.text} />
          </div>
        ))}
      {/* 复制按钮浮在消息右下角、悬停才出现，不占布局高度：回答结束时不会因为它多出一行 */}
      {item.text && !item.streaming && !copied && (
        <ChromeTooltip label="复制">
          <button
            type="button"
            aria-label="复制"
            onClick={() =>
              void navigator.clipboard
                .writeText(item.text)
                .then(() => toast.success("已复制"))
                .catch(() => toast.error("复制失败"))
            }
            className="text-muted-foreground hover:bg-chrome-hover hover:text-foreground focus-visible:ring-node-ring/60 bg-background/80 absolute right-0 bottom-0 grid size-6 place-items-center rounded-md opacity-0 outline-none backdrop-blur-sm transition-opacity duration-120 group-focus-within/msg:opacity-100 group-hover/msg:opacity-100 focus-visible:ring-2"
          >
            <Copy className="size-3.5" />
          </button>
        </ChromeTooltip>
      )}
    </div>
  );
}

/** 消息流里的提示卡 */
function Card({
  tone,
  icon,
  children,
  actions,
}: {
  tone: "neutral" | "error";
  icon?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "agent-inset flex flex-col gap-2 rounded-xl px-3 py-2.5 text-[13px] leading-relaxed",
        tone === "error" &&
          "bg-destructive/5 shadow-[0_0_0_1px_color-mix(in_oklab,var(--destructive)_45%,transparent)]",
        tone === "neutral" && "from-foreground/4 to-foreground/2 bg-linear-to-b",
      )}
    >
      <div className="flex items-start gap-2">
        {icon && (
          <span className={cn("mt-0.5 shrink-0", tone === "error" && "text-destructive")}>
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {actions && <div className="flex flex-wrap justify-end gap-1.5">{actions}</div>}
    </div>
  );
}

/** 运行的非正常收尾：失败、停止、暂停；可继续的给「继续」，早先设过额度又用完的旧运行可以追加额度 */
function StatusCard({
  onPrompt,
  item,
  ctl,
}: {
  onPrompt?: (text: string, mode?: AgentMode) => void;
  item: Extract<TimelineItem, { type: "status" }>;
  ctl: AgentController;
}) {
  const text = runStatusText(item.status, item.title, item.hint);
  const { t } = useTranslation("agent");
  const canResume = ["interrupted", "budget_exhausted", "step_limit"].includes(item.status);
  const [resuming, setResuming] = useState(false);
  const topUp = item.status === "budget_exhausted";
  const original = ctl.state.events?.find(
    (e) => e.run_id === item.runId && e.type === "message.user" && !e.data?.steer,
  )?.data?.text;
  const reedit =
    onPrompt &&
    !ctl.busy &&
    typeof original === "string" &&
    !!original &&
    (item.status === "timeout" || item.status === "failed" || item.status === "canceled");
  // 只有这一轮是最新的、画布上没有别的运行时，「继续」才有意义
  const live = ctl.state.runs[item.runId];
  const latestRun = canResume && ctl.state.events?.findLast((e) => e.type === "run.status")?.run_id;
  const resumable =
    canResume &&
    !ctl.busy &&
    live?.status === item.status &&
    (!latestRun || latestRun === item.runId);
  const resume = async () => {
    if (resuming || !resumable) return;
    setResuming(true);
    try {
      if (topUp) await ctl.resume(item.runId, 20);
      else await ctl.resume(item.runId);
    } finally {
      setResuming(false);
    }
  };
  const failed = item.status === "failed" || item.status === "timeout";
  return (
    <Card
      tone={failed ? "error" : "neutral"}
      icon={failed ? <TriangleAlert className="size-4" /> : <CircleStop className="size-4" />}
      actions={
        reedit ? (
          <Button size="sm" variant="outline" onClick={() => onPrompt(original)}>
            {t("reader.reedit")}
          </Button>
        ) : (
          resumable && (
            <Button
              size="sm"
              variant="outline"
              disabled={resuming}
              aria-busy={resuming}
              onClick={() => void resume()}
            >
              <Play />
              {topUp ? t("reader.topUp", { count: 20 }) : t("reader.resume")}
            </Button>
          )
        )
      }
    >
      <p className="font-medium">{text?.title ?? "运行结束"}</p>
      <p className="text-muted-foreground">
        {item.error ||
          (item.status === "timeout"
            ? t(reedit ? "reader.timedOut" : "runStatus.timeout.hint")
            : text?.hint)}
      </p>
    </Card>
  );
}
