import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
  type RefObject,
} from "react";
import { useReducedMotion } from "motion/react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { quoteRange, type AgentQuote } from "@/utils/agent/reader";
import { anchoredScrollTop } from "@/utils/agent/message-scroll";
import type { TimelineItem } from "@/utils/agent/timeline";
import { useAgentSettings, type ReadingSettings } from "@/store/agent-settings";

const STICK_PX = 48;
export type ReadingHandle = { locate: (quote: AgentQuote) => void };
export type ReadingPosition = { top: number; bottom: boolean; unread?: string };
export type ReadingPositions = RefObject<Map<string, ReadingPosition>>;

/** 用原生 Range 高亮选段，不修改 Markdown DOM 或抢走编辑器里的选区。 */
function markSource(range: Range, root: HTMLElement) {
  if (typeof Highlight !== "undefined" && typeof CSS !== "undefined" && CSS.highlights) {
    const mark = new Highlight(range);
    CSS.highlights.set("agent-quote", mark);
    return () => {
      if (CSS.highlights.get("agent-quote") === mark) CSS.highlights.delete("agent-quote");
    };
  }
  const node = range.startContainer.parentElement?.closest("p,li,h3,h4,pre") ?? root;
  node.setAttribute("data-source-mark", "");
  return () => node.removeAttribute("data-source-mark");
}

function findEntry(list: HTMLElement, key?: string) {
  return Array.from(list.querySelectorAll<HTMLElement>("[data-entry]")).find(
    (row) => row.dataset.entry === key,
  );
}

function readingAnchor(el: HTMLElement) {
  const top = el.getBoundingClientRect().top;
  const node = Array.from(
    el.querySelectorAll<HTMLElement>(
      ".agent-prose :is(h3,h4,p,li), [data-reader-bubble], [data-director-form]",
    ),
  ).find((item) => item.getBoundingClientRect().bottom > top + 44);
  return node ? { node, offset: node.getBoundingClientRect().top - top } : null;
}

/** 同一滚动容器同时处理补页、流式到达和选段跳转。用户正在阅读时，优先保留位置。 */
export function useConversationScroll(
  timeline: TimelineItem[],
  reading: ReadingSettings | undefined,
  positions: ReadingPositions | undefined,
  draftKey: string,
  handle: Ref<ReadingHandle> | undefined,
) {
  const { t } = useTranslation("agent");
  const reduce = useReducedMotion();
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const [unread, setUnread] = useState<string>();
  const firstUnread = useRef<string | undefined>(undefined);
  const changeUnread = useCallback((key?: string) => {
    if (key === firstUnread.current) return;
    firstUnread.current = key;
    setUnread(key);
  }, []);
  const [back, setBack] = useState<{ top: number; focus: HTMLElement | null } | null>(null);
  const lastHeight = useRef(0);
  const previousFirst = useRef<string | undefined>(undefined);
  const firstRow = useRef<{ node: HTMLElement; top: number } | null>(null);
  const clearMark = useRef<(() => void) | null>(null);
  useEffect(() => () => clearMark.current?.(), []);
  const firstKey = timeline[0]?.key;
  const latest = timeline.findLast(
    (item) =>
      (item.type === "assistant" && item.text) || item.type === "approval" || item.type === "card",
  );
  const latestKey = latest?.key;
  const text = latest?.type === "assistant" ? latest.text : undefined;
  const last = useRef({ key: latestKey, text });
  const incoming = useRef<HTMLElement | null>(null);
  const pausedAt = useRef<string | undefined>(undefined);

  const refresh = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const room = el.scrollHeight - el.clientHeight;
    if (progress.current)
      progress.current.style.transform =
        "scaleX(" + (room > 1 ? Math.min(1, Math.max(0, el.scrollTop / room)) : 0) + ")";
    if (!positions) return;
    positions.current.set(draftKey, {
      top: el.scrollTop,
      bottom: stuck.current,
      unread: firstUnread.current,
    });
  }, [positions, draftKey]);

  useLayoutEffect(() => {
    const el = scroller.current;
    const saved = positions?.current.get(draftKey);
    if (!el || !saved) return;
    stuck.current = saved.bottom;
    if (!saved.bottom) el.scrollTop = saved.top;
    changeUnread(saved.unread);
  }, [positions, draftKey, changeUnread]);

  const follow = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const selection = el.ownerDocument.getSelection();
    if (reading && selection && !selection.isCollapsed && el.contains(selection.anchorNode))
      stuck.current = false;
    // 新长文长过一屏时把开头留在视口里。用户主动回到底部才恢复跟随。
    const entry = incoming.current;
    if (
      stuck.current &&
      entry?.isConnected &&
      el.clientHeight > 0 &&
      entry.offsetHeight > el.clientHeight + STICK_PX
    ) {
      stuck.current = false;
      pausedAt.current = entry.dataset.entry;
      el.scrollTop += entry.getBoundingClientRect().top - el.getBoundingClientRect().top - 12;
    }
    if (!stuck.current) incoming.current = null;
    if (stuck.current) el.scrollTop = el.scrollHeight;
    else if (el.scrollHeight > lastHeight.current + 1) setShowJump(true);
    lastHeight.current = el.scrollHeight;
    refresh();
  }, [reading, refresh]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (reading && latestKey !== last.current.key) {
      incoming.current = stuck.current && text ? (findEntry(el, latestKey) ?? null) : null;
      pausedAt.current = undefined;
    }
    if (!stuck.current) {
      if (previousFirst.current && previousFirst.current !== firstKey) {
        // 同一帧既补历史又收到新回复，只补偿原来第一条之前新增的高度。
        const row = firstRow.current;
        if (row?.node.isConnected) el.scrollTop += row.node.offsetTop - row.top;
        else el.scrollTop = anchoredScrollTop(el.scrollTop, lastHeight.current, el.scrollHeight);
      }
      const old = last.current;
      if (
        reading &&
        latestKey &&
        (old.key || previousFirst.current) &&
        pausedAt.current !== latestKey &&
        (old.key !== latestKey || old.text !== text) &&
        !firstUnread.current
      )
        changeUnread(latestKey);
    }
    if (previousFirst.current !== firstKey) {
      const node = content.current?.querySelector<HTMLElement>("[data-entry]");
      firstRow.current = node ? { node, top: node.offsetTop } : null;
    }
    previousFirst.current = firstKey;
    last.current = { key: latestKey, text };
    follow();
  }, [firstKey, latestKey, text, reading, changeUnread, follow]);

  const anchor = useRef<ReturnType<typeof readingAnchor>>(null);
  useLayoutEffect(() => {
    if (!reading) return;
    // 在 React 把新密度写到 DOM 之前读取旧行的位置。平时滚动无需逐段测量。
    return useAgentSettings.subscribe((next, prev) => {
      const el = scroller.current;
      if (!el || stuck.current) return;
      if (
        next.textSize !== prev.textSize ||
        next.spacing !== prev.spacing ||
        next.focusReading !== prev.focusReading
      )
        anchor.current = readingAnchor(el);
    });
  }, [reading]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!reading || !el) return;
    const snapshot = anchor.current;
    if (!stuck.current && snapshot?.node.isConnected) {
      el.scrollTop +=
        snapshot.node.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        snapshot.offset;
      refresh();
    }
    anchor.current = null;
  }, [reading, refresh]);

  useEffect(() => {
    const el = content.current;
    if (!el) return;
    const observer = new ResizeObserver(follow);
    observer.observe(el);
    if (scroller.current) observer.observe(scroller.current);
    return () => observer.disconnect();
  }, [follow]);

  const clearUnread = () => {
    changeUnread();
    refresh();
  };
  const onScroll = () => {
    const el = scroller.current!;
    stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
    if (stuck.current) {
      pausedAt.current = undefined;
      changeUnread();
    }
    setShowJump(!stuck.current);
    refresh();
  };
  const scrollTo = (top: number) => {
    const el = scroller.current;
    if (!el) return;
    if (el.scrollTo) el.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
    else el.scrollTop = top;
  };
  const jump = () => {
    const el = scroller.current;
    if (!el) return;
    if (back) {
      clearMark.current?.();
      back.focus?.focus({ preventScroll: true });
      scrollTo(back.top);
      setBack(null);
      return;
    }
    const target = unread && findEntry(el, unread);
    clearUnread();
    if (target) {
      scrollTo(
        el.scrollTop + target.getBoundingClientRect().top - el.getBoundingClientRect().top - 12,
      );
      return;
    }
    stuck.current = true;
    setShowJump(false);
    scrollTo(el.scrollHeight);
  };
  const locate = (quote: AgentQuote) => {
    const el = scroller.current;
    const source = el?.querySelector<HTMLElement>(`[data-reply-seq="${quote.seq}"]`);
    const range = source && quoteRange(source, quote);
    if (!el || !source || !range) {
      toast.info(t("reader.missing"));
      return;
    }
    const rect = range.getBoundingClientRect();
    const focus = el.ownerDocument.activeElement;
    setBack({ top: el.scrollTop, focus: focus instanceof HTMLElement ? focus : null });
    stuck.current = false;
    clearMark.current?.();
    const remove = markSource(range, source);
    const timer = window.setTimeout(remove, 1900);
    clearMark.current = () => {
      window.clearTimeout(timer);
      remove();
    };
    scrollTo(el.scrollTop + rect.top - el.getBoundingClientRect().top - 64);
  };
  useImperativeHandle(handle, () => ({ locate }));
  return {
    scroller,
    content,
    progress,
    onScroll,
    jump,
    locate,
    showJump: showJump || !!back,
    caption: back ? t("reader.back") : unread ? t("reader.unread") : "",
  };
}
