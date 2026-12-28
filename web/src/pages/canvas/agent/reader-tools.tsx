import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion, useAnimate, useReducedMotion } from "motion/react";
import {
  ALargeSmall,
  BookHeart,
  BookOpen,
  Bookmark,
  Columns2,
  Eraser,
  History,
  PencilLine,
  ScanEye,
  Sparkle,
} from "lucide-react";

import wave from "@/assets/auth/wave.webp";
import board from "@/assets/auth/board.webp";
import jump from "@/assets/auth/jump.webp";
import { Logo } from "@/components/brand/logo";
import { ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { DURATION, EASE_OUT, TAP, STAGGER } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { AgentApprovalDto } from "@/api/agent/type";
import { useAgentSettings } from "@/store/agent-settings";
import { AGENT_ICON_BTN, AGENT_POP } from "./styles";

/** 打招呼的短动作只由点击触发。动画退出后回到原尺寸和表情。 */
export function Greeting({ large = false }: { large?: boolean }) {
  const { t } = useTranslation("agent");
  const reduce = useReducedMotion();
  const [pose, setPose] = useState(0);
  const next = useRef(0);
  useEffect(() => {
    if (!pose) return;
    const timer = window.setTimeout(() => setPose(0), 1050);
    return () => window.clearTimeout(timer);
  }, [pose]);
  const src = pose ? (pose % 2 ? wave : jump) : large ? board : undefined;
  return (
    <motion.button
      type="button"
      aria-label={t("reader.greet")}
      className={cn(
        "relative grid shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-node-ring/60",
        large ? "size-[clamp(52px,20cqh,104px)] [@container(height<230px)]:hidden" : "mr-1 size-8",
      )}
      whileTap={reduce ? undefined : TAP}
      whileHover={reduce ? undefined : { rotate: -5, y: -1 }}
      transition={{ duration: DURATION.fast, ease: EASE_OUT }}
      onClick={() => setPose(++next.current)}
    >
      <motion.span
        key={pose}
        aria-hidden
        className="block size-full"
        initial={false}
        animate={
          pose && !reduce
            ? { y: [0, 1, -5, 0], rotate: [0, -3, 6, 0], scale: [1, 0.94, 1.03, 1] }
            : { y: 0, rotate: 0, scale: 1 }
        }
        transition={{ duration: DURATION.slow, ease: EASE_OUT }}
      >
        <Logo src={src} size={large ? 100 : 28} className="mx-auto size-full" />
      </motion.span>
      {pose > 0 &&
        !reduce &&
        ["top-0 left-0", "right-0 top-1/4", "bottom-1 left-1"].map((place, i) => (
          <motion.span
            aria-hidden
            key={pose + "-" + i}
            className={cn("text-beam-bright pointer-events-none absolute", place)}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: [0, 1, 0], y: [2, -3, -7], scale: [0.6, 1.15, 0.8] }}
            transition={{ duration: DURATION.base, delay: i * STAGGER, ease: EASE_OUT }}
          >
            <Sparkle className={cn("fill-current", large ? "size-3.5" : "size-2")} />
          </motion.span>
        ))}
    </motion.button>
  );
}

const settings = [
  { key: "textSize", label: "size", values: ["small", "normal", "large"] },
  { key: "spacing", label: "spacing", values: ["compact", "relaxed", "loose"] },
] as const;

export function ReadingMenu() {
  const { t } = useTranslation("agent");
  const preferences = useAgentSettings();
  return (
    <Popover>
      <ChromeTooltip label={t("reader.reading")} side="bottom">
        <PopoverTrigger className={AGENT_ICON_BTN} aria-label={t("reader.reading")}>
          <ALargeSmall />
        </PopoverTrigger>
      </ChromeTooltip>
      <PopoverContent
        side="bottom"
        align="end"
        className={cn(
          AGENT_POP,
          "agent-scroll w-[min(260px,calc(100vw-24px))] max-h-(--available-height) gap-4 p-4 motion-reduce:animate-none",
        )}
      >
        <PopoverTitle className="sr-only">{t("reader.reading")}</PopoverTitle>
        {settings.map(({ key, label, values }) => (
          <fieldset key={key} className="min-w-0">
            <legend className="text-muted-foreground mb-1.5 text-xs">{t(`reader.${label}`)}</legend>
            <div className="bg-chrome-hover grid grid-cols-3 gap-1 rounded-xl p-1">
              {values.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={preferences[key] === value}
                  aria-label={t(`reader.${value}`)}
                  className="hover:bg-chrome-hover focus-visible:ring-node-ring/60 aria-pressed:bg-panel aria-pressed:ring-chrome-border min-h-9 rounded-lg px-1 text-[13px] outline-none transition-colors duration-120 focus-visible:ring-2 aria-pressed:shadow-sm aria-pressed:ring-1"
                  onClick={() => preferences.patch({ [key]: value })}
                >
                  {t(`reader.${value}`)}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        <label className="flex items-center justify-between gap-2 text-[13px]">
          {t("reader.focus")}
          <Switch
            aria-label={t("reader.focus")}
            checked={preferences.focusReading}
            onCheckedChange={(focusReading) => preferences.patch({ focusReading })}
          />
        </label>
      </PopoverContent>
    </Popover>
  );
}

const shortcuts = [
  ["list", BookHeart],
  ["remember", Bookmark],
  ["edit", PencilLine],
  ["forget", Eraser],
  ["library", BookOpen],
  ["history", History],
  ["review", ScanEye],
  ["compare", Columns2],
] as const;

/** 仅准备可修改的提示。记忆和经验的内容、确认结果均由真实工具返回。 */
export function CreativeMenu({
  onJournal,
  pendingId,
  approvals,
  onPrompt,
  disabled,
}: {
  onJournal?: () => void;
  pendingId?: string;
  approvals: Record<string, AgentApprovalDto>;
  onPrompt: (text: string) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation("agent");
  const [open, setOpen] = useState(false);
  const [icon, animate] = useAnimate<HTMLSpanElement>();
  const reduce = useReducedMotion();
  const previous = useRef(pendingId);
  useEffect(() => {
    const id = previous.current;
    previous.current = pendingId;
    const saved = id && approvals?.[id];
    if (
      !reduce &&
      icon.current &&
      saved &&
      saved.status === "approved" &&
      saved.decision?.creative_memory
    ) {
      void animate(
        icon.current,
        { scale: [1, 1.2, 1], rotate: [0, -8, 0] },
        { duration: DURATION.slow, ease: EASE_OUT },
      );
    }
  }, [pendingId, approvals, icon, animate, reduce]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ChromeTooltip label={t("reader.creative")} side="bottom">
        <PopoverTrigger
          aria-label={t("reader.creative")}
          className={AGENT_ICON_BTN}
          disabled={disabled}
        >
          <span ref={icon} aria-hidden>
            <BookHeart />
          </span>
        </PopoverTrigger>
      </ChromeTooltip>
      <PopoverContent
        side="bottom"
        align="end"
        finalFocus={false}
        className={cn(
          AGENT_POP,
          "agent-scroll w-[min(245px,calc(100vw-24px))] max-h-(--available-height) gap-0.5 p-2 motion-reduce:animate-none",
        )}
      >
        <PopoverTitle className="sr-only">{t("reader.creative")}</PopoverTitle>
        {onJournal && (
          <button
            type="button"
            className="text-foreground bg-chrome-hover hover:bg-foreground/10 focus-visible:ring-node-ring/60 mb-1 flex min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-medium outline-none focus-visible:ring-2"
            onClick={() => {
              setOpen(false);
              onJournal();
            }}
          >
            <BookOpen className="size-4" />
            {t("growth.open")}
          </button>
        )}
        {shortcuts.map(([key, Icon]) => (
          <button
            type="button"
            key={key}
            disabled={disabled}
            className={cn(
              "hover:bg-chrome-hover focus-visible:ring-node-ring/60 flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-left text-[13px] outline-none focus-visible:ring-2",
              key === "library" && "border-chrome-border mt-1 border-t",
            )}
            onClick={() => {
              setOpen(false);
              onPrompt(t(`reader.prompt.${key}`));
            }}
          >
            <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
            {t(`reader.${key}`)}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
