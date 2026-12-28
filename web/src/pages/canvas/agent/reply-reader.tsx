import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "motion/react";
import { ChevronDown, ChevronUp, Copy, List, Quote, CornerUpLeft, X } from "lucide-react";
import { toast } from "sonner";

import { Popover, PopoverTrigger, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { DURATION, EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { readSelection, type AgentQuote } from "@/utils/agent/reader";
import { Markdown } from "./markdown";
import { AGENT_ICON_BTN, AGENT_POP } from "./styles";

export type ReaderActions = {
  cite: (quote: AgentQuote) => void;
  locate: (quote: AgentQuote) => void;
  prompt: (text: string) => void;
};

type Viewport = RefObject<HTMLDivElement | null>;

/** 标题来自已渲染的 Markdown，代码块中的井号和普通行内粗体不会生成目录。 */
export function ReplyBody({
  text,
  seq,
  streaming,
}: {
  text: string;
  seq?: number;
  streaming: boolean;
}) {
  const { t } = useTranslation("agent");
  const body = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [headings, setHeadings] = useState<HTMLElement[]>([]);
  const [index, setIndex] = useState(0);
  const destination = useRef<{ index: number; top: number } | null>(null);
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    if (streaming || !body.current) return;
    const titles = Array.from(body.current.querySelectorAll<HTMLElement>("h3, h4")).filter((h) =>
      h.textContent?.trim(),
    );
    setHeadings(titles.length >= 3 ? titles : []);
    setIndex(0);
    destination.current = null;
  }, [text, streaming]);
  useEffect(() => {
    const nav = bar.current;
    const viewport = nav?.closest<HTMLElement>("[data-agent-list]");
    if (!nav || !viewport) return;
    let frame = 0;
    const refresh = () => {
      frame = 0;
      const rect = nav.getBoundingClientRect();
      const bounds = viewport.getBoundingClientRect();
      if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) return;
      const chosen = destination.current;
      if (chosen && Math.abs(viewport.scrollTop - chosen.top) < 2) {
        setIndex(chosen.index);
        destination.current = null;
        return;
      }
      const last = headings.at(-1)!.getBoundingClientRect();
      const atEnd =
        viewport.scrollHeight > viewport.clientHeight + 2 &&
        last.top < bounds.bottom &&
        viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 2;
      const current = atEnd
        ? headings.length - 1
        : headings.findLastIndex((h) => h.getBoundingClientRect().top <= rect.bottom + 12);
      setIndex(Math.max(0, current));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(refresh);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(viewport);
    observer.observe(body.current!);
    const cancel = () => {
      destination.current = null;
    };
    viewport.addEventListener("scroll", schedule, { passive: true });
    viewport.addEventListener("wheel", cancel, { passive: true });
    viewport.addEventListener("touchstart", cancel, { passive: true });
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.removeEventListener("scroll", schedule);
      viewport.removeEventListener("wheel", cancel);
      viewport.removeEventListener("touchstart", cancel);
    };
  }, [headings]);
  const go = (i: number) => {
    const heading = headings[i];
    const viewport = bar.current?.closest<HTMLElement>("[data-agent-list]");
    if (!heading || !viewport) return;
    setOpen(false);
    const top =
      viewport.scrollTop +
      heading.getBoundingClientRect().top -
      viewport.getBoundingClientRect().top -
      (bar.current?.offsetHeight ?? 0) -
      8;
    destination.current = {
      index: i,
      top: Math.min(Math.max(0, top), viewport.scrollHeight - viewport.clientHeight),
    };
    setIndex(i);
    viewport.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  };
  return (
    <div className="relative min-w-0">
      {headings.length >= 3 && (
        <nav
          ref={bar}
          className="bg-popover/95 border-chrome-border sticky top-0 z-10 mb-2 flex min-w-0 items-center gap-1 border-b py-1 text-xs backdrop-blur-xl"
          aria-label={t("reader.contents")}
        >
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              className="hover:bg-chrome-hover focus-visible:ring-node-ring/60 flex min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 py-2 text-left outline-none focus-visible:ring-2"
              aria-label={t("reader.contents")}
            >
              <List aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{headings[index]?.textContent}</span>
              <ChevronDown aria-hidden className="size-3.5 shrink-0" />
            </PopoverTrigger>
            <PopoverContent
              align="start"
              side="bottom"
              finalFocus={false}
              className={cn(
                AGENT_POP,
                "agent-scroll max-h-[min(50dvh,var(--available-height))] w-[min(300px,calc(100vw-24px))] gap-0.5 p-2",
              )}
            >
              <PopoverTitle className="sr-only">{t("reader.contents")}</PopoverTitle>
              {headings.map((heading, i) => (
                <button
                  type="button"
                  key={i}
                  aria-current={i === index ? true : undefined}
                  onClick={() => go(i)}
                  className="hover:bg-chrome-hover aria-current:bg-chrome-hover min-h-10 shrink-0 rounded-lg px-2.5 py-1.5 text-left text-[13px] wrap-anywhere"
                >
                  {heading.textContent}
                </button>
              ))}
            </PopoverContent>
          </Popover>
          <span className="text-muted-foreground tabular-nums">
            {index + 1} / {headings.length}
          </span>
          <button
            type="button"
            aria-label={t("reader.prev")}
            disabled={index === 0}
            onClick={() => go(index - 1)}
            className={AGENT_ICON_BTN}
          >
            <ChevronUp />
          </button>
          <button
            type="button"
            aria-label={t("reader.next")}
            disabled={index + 1 === headings.length}
            onClick={() => go(index + 1)}
            className={AGENT_ICON_BTN}
          >
            <ChevronDown />
          </button>
        </nav>
      )}
      <div
        ref={body}
        data-reply-seq={streaming ? undefined : seq}
        className="agent-prose text-foreground/95 min-w-0 wrap-anywhere"
      >
        <Markdown text={text} />
      </div>
    </div>
  );
}

/** 工具条限制在消息视口内。按下时保留选区，复制和追问都只取选中的文字。 */
export function SelectionTools({
  viewport,
  onQuote,
}: {
  viewport: Viewport;
  onQuote: (quote: AgentQuote) => void;
}) {
  const { t } = useTranslation("agent");
  const reduce = useReducedMotion();
  const [picked, setPicked] = useState<{ quote: AgentQuote; left: number; top: number } | null>(
    null,
  );
  useEffect(() => {
    const list = viewport.current;
    if (!list) return;
    const doc = list.ownerDocument;
    let frame = 0;
    const clear = () => {
      cancelAnimationFrame(frame);
      setPicked(null);
    };
    const change = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const found = readSelection(list, doc.getSelection());
        if (!found) {
          setPicked(null);
          return;
        }
        const rect = found.range.getBoundingClientRect();
        const bounds = list.getBoundingClientRect();
        if (rect.bottom < bounds.top || rect.top > bounds.bottom) {
          setPicked(null);
          return;
        }
        const left = Math.max(
          8,
          Math.min((rect.left + rect.right) / 2 - bounds.left - 91, list.clientWidth - 190),
        );
        const above = rect.top - bounds.top - 49;
        const top =
          above >= 4
            ? above
            : Math.max(4, Math.min(list.clientHeight - 46, rect.bottom - bounds.top + 6));
        setPicked({ quote: found.quote, left, top });
      });
    };
    doc.addEventListener("selectionchange", change);
    list.addEventListener("scroll", clear, { passive: true });
    window.addEventListener("resize", clear);
    return () => {
      cancelAnimationFrame(frame);
      doc.removeEventListener("selectionchange", change);
      list.removeEventListener("scroll", clear);
      window.removeEventListener("resize", clear);
    };
  }, [viewport]);
  if (!picked) return null;
  const dismiss = () => {
    setPicked(null);
    document.getSelection()?.removeAllRanges();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(picked.quote.text);
      dismiss();
      toast.success(t("reader.copied"));
    } catch {
      toast.error(t("reader.failed"));
    }
  };
  return (
    <motion.div
      role="group"
      className="agent-raised bg-menu absolute z-20 flex max-w-[calc(100%-16px)] items-center gap-1 rounded-xl p-1 text-xs"
      style={{ left: picked.left, top: picked.top }}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.fast, ease: EASE_OUT }}
      onPointerDown={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          dismiss();
        }
      }}
    >
      <button
        type="button"
        aria-label={t("reader.quote")}
        className="hover:bg-chrome-hover flex min-h-8 items-center gap-1 rounded-lg px-2 whitespace-nowrap"
        onClick={() => {
          dismiss();
          onQuote(picked.quote);
        }}
      >
        <Quote className="size-3.5" />
        {t("reader.quote")}
      </button>
      <button
        type="button"
        className="hover:bg-chrome-hover flex min-h-8 items-center gap-1 rounded-lg px-2 whitespace-nowrap"
        onClick={() => void copy()}
      >
        <Copy className="size-3.5" />
        {t("reader.copy")}
      </button>
    </motion.div>
  );
}

/** 同一段引文在草稿里可移除，发出以后可以回到来源。 */
export function QuoteLine({
  quote,
  onLocate,
  onRemove,
}: {
  quote: AgentQuote;
  onLocate: () => void;
  onRemove?: () => void;
}) {
  const { t } = useTranslation("agent");
  return (
    <div
      className={cn(
        "bg-chrome-hover flex min-w-0 items-center gap-1 rounded-xl px-2 text-xs",
        onRemove ? "mx-2.5 mt-2" : "max-w-[88%] self-end",
      )}
    >
      <button
        type="button"
        aria-label={t("reader.source")}
        title={quote.text}
        onClick={onLocate}
        className="text-muted-foreground hover:text-foreground flex min-h-9 min-w-0 flex-1 items-center gap-2 py-2 text-left"
      >
        <Quote aria-hidden className="size-3.5 shrink-0" />
        <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">{quote.text}</span>
        <CornerUpLeft aria-hidden className="size-3.5 shrink-0" />
      </button>
      {onRemove && (
        <button
          aria-label={t("reader.remove")}
          type="button"
          onClick={onRemove}
          className={AGENT_ICON_BTN}
        >
          <X />
        </button>
      )}
    </div>
  );
}
