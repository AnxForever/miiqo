import { MOD } from "@/components/canvas-editor/keys";
import { AgentMark } from "@/components/brand/agent-mark";

import { ChromeButton, ChromePill, ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

/** 右下角的 Agent 入口：浮窗打开时是按下态；没有已发布的 Agent 模型时变淡并说明原因 */
export function AgentLauncher({
  open,
  available,
  running,
  onToggle,
}: {
  /** 浮窗是否打开 */
  open: boolean;
  /** 有没有可用的 Agent 模型；null 是还在加载 */
  available: boolean | null;
  /** Agent 是否正在运行：浮窗收起时用一个小点提示 */
  running: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation("common");
  const name = t("brand.agent");
  const disabled = available === false;
  return (
    <ChromePill>
      <ChromeTooltip
        label={
          disabled ? t("brand.unavailable") : open ? t("brand.closeAgent") : t("brand.openAgent")
        }
        shortcut={disabled ? undefined : `${MOD}/`}
        side="top"
      >
        <ChromeButton
          aria-label={name}
          aria-pressed={open}
          aria-disabled={disabled}
          active={open}
          size="lg"
          // 不用 disabled 属性：禁用的按钮不触发 Tooltip，用户就看不到为什么不能点
          className={cn(
            "gap-1.5 px-3 text-[13px] font-medium whitespace-nowrap max-sm:px-2.5",
            disabled && "opacity-40",
          )}
          onClick={() => !disabled && onToggle()}
        >
          <AgentMark size={22} />
          <span>{name}</span>
          {running && !open && (
            <span
              className="bg-status-running size-1.5 motion-safe:animate-pulse rounded-full"
              aria-label={t("brand.running")}
            />
          )}
        </ChromeButton>
      </ChromeTooltip>
    </ChromePill>
  );
}
