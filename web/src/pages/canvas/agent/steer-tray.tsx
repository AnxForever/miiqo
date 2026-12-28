import { useTranslation } from "react-i18next";
import { useState, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { withdrawAgentInterjection } from "@/api/agent";
import { AGENT_ICON_BTN } from "./styles";
import { Clock, ImageIcon, PencilLine } from "lucide-react";

import { DURATION, EASE_OUT } from "@/lib/motion";
import { parseMessage } from "@/utils/agent/chips";

/** 队列最多直接显示几条，其余折叠成「还有 N 条」 */
const MAX_SHOWN = 3;

export type SteerTrayItem = {
  key: string;
  id?: string;
  runId?: string;
  text: string;
  /** 带了几张图片附件；没带或不传就不显示 */
  images?: number;
};

/**
 * 队列里现在要画哪几条
 * @param items 全部排队的插话
 * @param expanded 用户有没有点开「还有 N 条」
 * @returns 要画的条目，和被折叠的条数
 */
export function visibleSteers(items: readonly SteerTrayItem[], expanded: boolean) {
  const shown = expanded ? items : items.slice(0, MAX_SHOWN);
  return { shown, hidden: items.length - shown.length };
}

/** 一行只放一句话：节点引用显示成名字，超长由样式截断，全文放在 title 里 */
const plain = (text: string) =>
  parseMessage(text)
    .map((p) => (p.kind === "text" ? p.text : p.chip.name))
    .join("")
    .replace(/\s+/g, " ")
    .trim();

/**
 * 插话队列：还没被 Agent 读到的插话，收在输入框顶部的托盘里，一条一行。
 * 读到之后由消息流接手（从这里消失，对话里出现实线气泡）。
 */
export function SteerTray({
  items,
  onEdit,
}: {
  items: readonly SteerTrayItem[];
  onEdit?: (text: string) => void;
}) {
  const { t } = useTranslation("agent");
  const [expanded, setExpanded] = useState(false);
  const reduce = useReducedMotion();
  if (items.length === 0) return null;
  const { shown, hidden } = visibleSteers(items, expanded);
  const collapsible = items.length > MAX_SHOWN;

  return (
    <div className="border-foreground/8 flex max-h-[min(25dvh,12rem)] flex-col overflow-y-auto overscroll-contain border-b px-1 pt-1 pb-1">
      <AnimatePresence initial={false}>
        {shown.map((item) => {
          const text = plain(item.text);
          return (
            <motion.div
              key={item.key}
              title={text}
              layout={reduce ? false : "position"}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: DURATION.exit } }}
              transition={{ duration: DURATION.base, ease: EASE_OUT }}
              className="text-foreground/80 flex min-h-9 shrink-0 items-center gap-2 overflow-hidden rounded-lg px-2 text-[12.5px]"
            >
              <Clock className="text-status-running size-3 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{text}</span>
              {item.images ? (
                <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-[11.5px]">
                  <ImageIcon aria-hidden className="size-3" />
                  {t("run.images", { count: item.images })}
                </span>
              ) : null}
              <QueueAction item={item} onEdit={onEdit} />
            </motion.div>
          );
        })}
      </AnimatePresence>
      {collapsible && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-node-ring/60 min-h-7 shrink-0 rounded-lg pr-2 pl-7 text-left text-xs outline-none focus-visible:ring-2"
        >
          {expanded ? t("run.less") : t("run.more", { count: hidden })}
        </button>
      )}
    </div>
  );
}

function QueueAction({ item, onEdit }: { item: SteerTrayItem; onEdit?: (text: string) => void }) {
  const { t } = useTranslation("agent");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const saving = useRef(false);
  if (!item.runId || !item.id) return null;
  if (done)
    return (
      <span role="status" className="text-muted-foreground text-xs">
        {t("growth.withdrawn")}
      </span>
    );
  const withdraw = async (edit: boolean) => {
    if (saving.current || !item.runId || !item.id) return;
    saving.current = true;
    setBusy(true);
    try {
      const result = await withdrawAgentInterjection(item.runId, item.id);
      if (result.withdrawn && result.id === item.id) {
        if (edit) onEdit?.(item.text);
        setDone(true);
        toast.success(t("growth.withdrawn"));
      }
    } catch {
      // 请求层显示错误。失败时保留仍在队列中的内容。
    } finally {
      setBusy(false);
      saving.current = false;
    }
  };
  return (
    <>
      {onEdit && !item.images && (
        <button
          type="button"
          disabled={busy}
          aria-label={t("growth.revise")}
          title={t("growth.revise")}
          className={AGENT_ICON_BTN}
          onClick={() => void withdraw(true)}
        >
          <PencilLine />
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        className="hover:bg-chrome-hover text-muted-foreground hover:text-foreground min-h-8 shrink-0 rounded-lg px-1.5 text-xs"
        onClick={() => void withdraw(false)}
      >
        {t(busy ? "growth.working" : "growth.withdraw")}
      </button>
    </>
  );
}
