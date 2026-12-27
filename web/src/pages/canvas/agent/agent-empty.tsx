import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Clapperboard, LayoutGrid, Users, type LucideIcon } from "lucide-react";

import { AgentMark } from "@/components/brand/agent-mark";
import { TAP_CARD } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** 空会话的文案：标题、副标题、起步建议、底部提示。画布 Agent 用默认的，短剧助手和后台助手传自己的 */
export type AgentEmptyCopy = {
  title: string;
  /** 副标题；不传或 null 不显示（后台助手不放说明文字） */
  subtitle?: string | null;
  starters: ReadonlyArray<{
    icon: LucideIcon;
    /** 填入输入框的提示词。 */
    text: string;
    /** 快捷入口标题，缺省时展示提示词。 */
    label?: string;
    /** 快捷入口产出的内容。 */
    description?: string;
  }>;
  /** 底部的键位提示；null 不显示 */
  hint: ReactNode | null;
};

function useWelcomeCopy(): AgentEmptyCopy {
  const { t } = useTranslation("common");
  return {
    title: t("brand.agentTitle"),
    subtitle: t("brand.agentIntro"),
    starters: [
      {
        icon: Clapperboard,
        label: t("brand.startScenes"),
        description: t("brand.startScenesDetail"),
        text: t("brand.startScenesPrompt"),
      },
      {
        icon: Users,
        label: t("brand.startPeople"),
        description: t("brand.startPeopleDetail"),
        text: t("brand.startPeoplePrompt"),
      },
      {
        icon: LayoutGrid,
        label: t("brand.startLayout"),
        description: t("brand.startLayoutDetail"),
        text: t("brand.startLayoutPrompt"),
      },
    ],
    hint: null,
  };
}

/** 点快捷入口只填入提示词，用户可以继续编辑后再发送。 */
export function AgentEmpty({
  onStarter,
  copy: customCopy,
  branded = !customCopy,
}: {
  onStarter: (text: string) => void;
  copy?: AgentEmptyCopy;
  /** 使用米可兔标识及统一的欢迎区布局。 */
  branded?: boolean;
}) {
  const reduce = useReducedMotion();
  const defaults = useWelcomeCopy();
  const copy = customCopy ?? defaults;
  return (
    <div className="agent-scroll flex min-h-0 flex-1 flex-col px-4 py-3 [container-type:size]">
      <div
        className={cn(
          "m-auto flex w-full flex-col",
          branded ? "max-w-88 gap-4 [@container(height<360px)]:gap-2.5" : "items-center gap-1",
        )}
      >
        <div className={cn("flex min-w-0 flex-col items-center text-center", branded && "gap-1.5")}>
          {branded ? (
            <AgentMark
              welcoming
              size={72}
              className="h-[clamp(40px,18cqh,80px)] w-auto [@container(height<246px)]:hidden"
            />
          ) : (
            <AgentMark welcoming size={44} className="mb-1" />
          )}
          <h3
            className={cn(
              "font-semibold tracking-[-0.02em]",
              branded ? "text-lg" : "text-center text-[15px]",
              !copy.subtitle && "mb-1",
            )}
          >
            {copy.title}
          </h3>
          {copy.subtitle && (
            <p
              className={cn(
                "text-muted-foreground",
                branded ? "text-balance text-xs leading-relaxed" : "mb-4 text-center text-xs",
              )}
            >
              {copy.subtitle}
            </p>
          )}
        </div>
        <div className={cn("flex w-full flex-col gap-1.5", !branded && "mb-4")}>
          {copy.starters.map(({ icon: Icon, text, label, description }, index) => (
            <motion.button
              key={text}
              type="button"
              whileTap={reduce ? undefined : TAP_CARD}
              onClick={() => onStarter(text)}
              className={cn(
                "group/starter ring-chrome-border hover:bg-chrome-hover focus-visible:ring-node-ring/60 flex items-center gap-3 rounded-xl px-3 text-left text-[13px] ring-1 outline-none transition-colors duration-120 focus-visible:ring-2",
                branded
                  ? "bg-chrome-hover/50 min-h-12 py-2 [@container(height<330px)]:min-h-10 [@container(height<330px)]:py-1"
                  : "h-10",
              )}
            >
              <span
                className={cn(
                  "text-muted-foreground grid shrink-0 place-items-center",
                  branded && "size-9 rounded-xl [@container(height<330px)]:size-7",
                  branded &&
                    [
                      "bg-orange-500/12 text-orange-700 dark:text-orange-300",
                      "bg-violet-500/12 text-violet-700 dark:text-violet-300",
                      "bg-teal-500/12 text-teal-700 dark:text-teal-300",
                    ][index % 3],
                )}
              >
                <Icon aria-hidden className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={branded ? "block font-medium" : "block truncate"}>
                  {label ?? text}
                </span>
                {description && (
                  <span className="text-muted-foreground block text-xs leading-4 [@container(height<300px)]:hidden">
                    {description}
                  </span>
                )}
              </span>
              <ArrowUpRight
                aria-hidden
                className={cn(
                  "text-muted-foreground size-3.5 shrink-0",
                  !branded &&
                    "opacity-0 group-hover/starter:opacity-100 group-focus-visible/starter:opacity-100",
                )}
              />
            </motion.button>
          ))}
        </div>
        {copy.hint !== null && (
          <p className="text-muted-foreground flex items-center gap-1.5 text-[11.5px]">
            {copy.hint}
          </p>
        )}
      </div>
    </div>
  );
}
