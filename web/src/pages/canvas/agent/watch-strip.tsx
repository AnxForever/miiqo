import { toast } from "sonner";
import { useRef, useState } from "react";
import i18n from "i18next";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp } from "lucide-react";

import { cn } from "@/lib/utils";
import { useAgentHighlight } from "@/store/agent-highlight";
import type { WatchSummary, WatchTaskState } from "@/utils/agent/watch";

import { useFocusNode } from "@/components/canvas-editor/use-focus-node";
import { ProgressRing } from "./progress-ring";

/** 任务状态文字的颜色：生成中蓝、成功绿、失败红 */
const STATUS_TONE: Record<WatchTaskState, string> = {
  running: "text-status-running",
  succeeded: "text-status-success",
  failed: "text-destructive",
};

/**
 * 监听条的呈现（纯展示，状态由上层给）：进度环 + 一句话 + 「不用等了」，点开向下列出每个任务。
 * 等待中进度环是蓝色，已全部结束在排队时是绿色；有失败时在一句话后追加红字「· N 项失败」。
 * 「不用等了」只取消 Agent 的跟进，生成照常完成，所以它不是危险操作，不需要二次确认。
 */
export function WatchStripView({
  summary,
  open,
  onToggle,
  canceling = false,
  onCancel,
  onLocate,
}: {
  summary: WatchSummary;
  open: boolean;
  onToggle: () => void;
  canceling?: boolean;
  onCancel: () => void;
  /** 点任务名：定位到画布上的节点 */
  onLocate: (nodeId: string) => void;
}) {
  // 纯展示函数不用 hook（测试会直接调用它走元素树）；切换语言后由外层 WatchStrip 的 useTranslation 触发重渲染
  const t = i18n.getFixedT(null, "agent");
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <div className="agent-inset bg-foreground/4 mx-3 mb-1.5 shrink-0 rounded-xl text-[12.5px]">
      <div className="flex items-center gap-1 p-1">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="hover:bg-chrome-hover focus-visible:ring-node-ring/60 flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left leading-5 outline-none transition-colors duration-120 focus-visible:ring-2"
        >
          <ProgressRing
            value={summary.settled}
            total={summary.total}
            className={
              summary.queued
                ? summary.failed
                  ? "stroke-destructive"
                  : "stroke-status-success"
                : "stroke-status-running"
            }
          />
          <span className="min-w-0 flex-1 wrap-anywhere tabular-nums">
            {summary.text}
            {summary.failed > 0 && (
              <span className="text-destructive whitespace-nowrap">
                {t("watch.failedCount", { count: summary.failed })}
              </span>
            )}
          </span>
          <Chevron className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
        </button>
        {!summary.queued && (
          <button
            type="button"
            disabled={canceling}
            onClick={onCancel}
            title={t("watch.stopHint")}
            aria-description={t("watch.stopHint")}
            className="text-muted-foreground hover:bg-chrome-hover hover:text-foreground focus-visible:ring-node-ring/60 min-h-9 shrink-0 rounded-lg px-2 text-xs outline-none transition-colors duration-120 focus-visible:ring-2 disabled:opacity-60"
          >
            {t(canceling ? "watch.stopping" : "watch.stopWaiting")}
          </button>
        )}
      </div>
      {open && (
        <ul className="agent-scroll mx-2 max-h-[min(22dvh,10rem)] overscroll-contain pb-1.5">
          {summary.tasks.length === 0 && (
            <li className="text-muted-foreground px-2 py-1 text-xs">{t("watch.empty")}</li>
          )}
          {summary.tasks.map((task) => (
            <li key={task.taskId} className="flex items-center gap-2 text-xs">
              <button
                type="button"
                aria-label={t("watch.locate", { label: task.label || t("watch.untitled") })}
                title={task.label}
                disabled={!task.nodeId}
                onClick={() => onLocate(task.nodeId)}
                className="hover:bg-chrome-hover focus-visible:ring-node-ring/60 min-h-8 min-w-0 flex-1 truncate rounded-md px-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:opacity-60"
              >
                {task.label || t("watch.untitled")}
              </button>
              <span className={cn("shrink-0 pr-1.5", STATUS_TONE[task.state])}>
                {task.statusText}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * 监听条（Agent 面板顶部、头部下方）：会话里有后台等待的生成时才出现。
 * 展开状态是本地的；点任务名定位到节点并短暂高亮。
 */
export function WatchStrip({
  summary,
  onCancel,
}: {
  summary: WatchSummary;
  onCancel: () => Promise<void>;
}) {
  // 订阅界面语言：切换语言时重渲染，WatchStripView 和 summary 的 getter 会读到新语言
  const { t } = useTranslation("agent");
  const [canceling, setCanceling] = useState(false);
  const lock = useRef(false);
  const [open, setOpen] = useState(false);
  const focus = useFocusNode();
  return (
    <WatchStripView
      summary={summary}
      open={open}
      onToggle={() => setOpen((v) => !v)}
      canceling={canceling}
      onCancel={async () => {
        if (lock.current) return;
        lock.current = true;
        setCanceling(true);
        try {
          await onCancel();
        } finally {
          lock.current = false;
          setCanceling(false);
        }
      }}
      onLocate={(id) => {
        if (focus(id)) useAgentHighlight.getState().touch([id]);
        else toast.info(t("watch.unavailable"));
      }}
    />
  );
}
