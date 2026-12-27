import { useTranslation } from "react-i18next";
import NumberFlow from "@number-flow/react";

import { ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { contextUsage, formatTokens, type ContextTone } from "@/utils/agent/context-usage";

import { ProgressRing } from "./progress-ring";
import { AGENT_ICON_BTN, AGENT_POP } from "./styles";

/** 环和进度条在各档位下的颜色 */
const TONE: Record<ContextTone, { stroke: string; bar: string }> = {
  normal: { stroke: "stroke-muted-foreground", bar: "bg-muted-foreground" },
  warn: { stroke: "stroke-status-warning", bar: "bg-status-warning" },
  danger: { stroke: "stroke-destructive", bar: "bg-destructive" },
};

/**
 * 输入框底栏的上下文环：当前对话已用多少 / 模型上限。空会话是空环，越用越满；
 * 接近上限变警示色。点开向上弹出：已用、上限、占比，以及一句说明——快满时 Agent 会自动压缩较早的对话。
 * 模型没配上限时只显示已用。
 */
export function ContextRing({ tokens, window }: { tokens: number; window: number }) {
  const { t } = useTranslation("agent");
  const { used, known, ratio, percent, tone } = contextUsage(tokens, window);
  const color = TONE[tone];
  const usedText = formatTokens(used);
  const totalText = formatTokens(window);
  const summary = known ? `${usedText} / ${totalText}` : usedText;

  return (
    <Popover>
      <ChromeTooltip label={`${t("composer.context")} ${summary}${known ? ` · ${percent}%` : ""}`}>
        <PopoverTrigger aria-label={t("composer.usage", { summary })} className={AGENT_ICON_BTN}>
          <ProgressRing value={used} total={known ? window : 0} className={color.stroke} />
        </PopoverTrigger>
      </ChromeTooltip>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        className={cn(
          AGENT_POP,
          "w-[min(240px,calc(100vw-24px))] max-h-(--available-height) gap-2 overflow-auto p-3 motion-reduce:animate-none",
        )}
      >
        <div className="flex items-end justify-between">
          <div>
            <p className="text-muted-foreground text-xs">{t("composer.context")}</p>
            <p className="text-lg font-semibold tabular-nums">{usedText}</p>
          </div>
          {known && (
            <div className="text-right">
              <p className="text-muted-foreground text-xs">{t("composer.limit")}</p>
              <p className="text-lg font-semibold tabular-nums">{totalText}</p>
            </div>
          )}
        </div>
        {known && (
          <>
            <div className="bg-foreground/10 h-1.5 overflow-hidden rounded-full">
              <div
                className={cn(
                  "h-full origin-left rounded-full transition-transform duration-[240ms] ease-(--motion-ease) motion-reduce:transition-none",
                  color.bar,
                )}
                style={{ transform: `scaleX(${ratio})` }}
              />
            </div>
            <p className="text-muted-foreground text-xs tabular-nums">
              {t("composer.used")} <NumberFlow value={percent} />%
            </p>
          </>
        )}
        <p className="text-muted-foreground text-[11.5px]">
          {t(known ? "composer.compress" : "composer.unknown")}
        </p>
      </PopoverContent>
    </Popover>
  );
}
