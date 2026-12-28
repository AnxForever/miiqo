import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  Clapperboard,
  Columns2,
  LayoutGrid,
  ScanEye,
  BookHeart,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { AgentMode } from "@/api/agent/type";
import { AgentMark } from "@/components/brand/agent-mark";
import { TAP_CARD } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Greeting } from "./reader-tools";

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
    /** 这个快捷入口对应的下一步模式。 */
    mode?: AgentMode;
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
        mode: "storyboard",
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
  creative = false,
  selectedCount = 0,
}: {
  onStarter: (text: string, mode?: AgentMode) => void;
  copy?: AgentEmptyCopy;
  /** 使用米可兔标识及统一的欢迎区布局。 */
  branded?: boolean;
  creative?: boolean;
  selectedCount?: number;
}) {
  const reduce = useReducedMotion();
  const defaults = useWelcomeCopy();
  const { t } = useTranslation("agent");
  const copy = customCopy ?? defaults;
  if (creative && !customCopy) {
    type Starter = AgentEmptyCopy["starters"][number];
    const review: Starter = {
      icon: ScanEye,
      label: t("reader.newReview"),
      text: t("reader.prompt.review"),
    };
    const trial: Starter = {
      icon: Columns2,
      label: t("reader.newVote"),
      text: t("reader.prompt.compare"),
    };
    const memory: Starter = {
      icon: BookHeart,
      label: t("reader.newMemory"),
      text: t("reader.prompt.remember"),
    };
    const actions =
      selectedCount > 1
        ? [trial, review, defaults.starters[0], memory]
        : selectedCount === 1
          ? [review, defaults.starters[0], trial, memory]
          : [...defaults.starters, memory];
    return (
      <div className="agent-scroll flex min-h-0 flex-1 flex-col px-5 py-3 [container-type:size]">
        <div className="m-auto flex w-full max-w-80 flex-col items-center gap-3 [@container(height<330px)]:gap-1">
          <Greeting large />
          <h3 className="mb-2 text-center text-xl font-semibold tracking-tight [@container(height<330px)]:text-base">
            {t("reader.newTitle")}
          </h3>
          <div className="divide-chrome-border w-full divide-y">
            {actions.map(({ text, label, icon: Icon, mode }) => (
              <motion.button
                key={text}
                type="button"
                onClick={() => onStarter(text, mode)}
                whileTap={reduce ? undefined : TAP_CARD}
                className="group/start text-foreground/90 hover:bg-chrome-hover focus-visible:ring-node-ring/60 flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm outline-none transition-colors duration-120 focus-visible:ring-2 [@container(height<330px)]:min-h-10"
              >
                <Icon aria-hidden className="text-muted-foreground size-4.5 shrink-0" />
                <span className="min-w-0 flex-1">{label}</span>
                <ArrowUpRight
                  aria-hidden
                  className="text-muted-foreground size-4 shrink-0 motion-safe:transition-transform motion-safe:duration-180 motion-safe:group-hover/start:translate-x-0.5 motion-safe:group-hover/start:-translate-y-0.5"
                />
              </motion.button>
            ))}
          </div>
        </div>
      </div>
    );
  }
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
          {copy.starters.map(({ icon: Icon, text, label, description, mode }, index) => (
            <motion.button
              key={text}
              type="button"
              whileTap={reduce ? undefined : TAP_CARD}
              onClick={() => onStarter(text, mode)}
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
                      "bg-amber-500/12 text-amber-800 dark:text-amber-300",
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
