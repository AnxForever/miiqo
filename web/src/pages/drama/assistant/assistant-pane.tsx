import { useTranslation } from "react-i18next";
import { AgentMark } from "@/components/brand/agent-mark";
import { BookOpenText, Clapperboard, FilePen } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { AgentPanel } from "@/pages/canvas/agent/agent-panel";
import type { AgentEmptyCopy } from "@/pages/canvas/agent/agent-empty";

import { useDramaAssistant } from "./use-drama-assistant";

const NO_NODES: never[] = [];

/**
 * 短剧助手：复用画布 Agent 的会话 / 消息 / 审批 / 输入组件（AgentPanel 的 embedded 形态），
 * 不复制组件；没有画布，所以没有节点引用和选中占位。
 */
export function AssistantPane() {
  const { t } = useTranslation("agent");
  const { ctl, models } = useDramaAssistant();
  if (models === null) {
    return (
      <div className="grid gap-3 p-4" aria-busy>
        <Skeleton className="h-6 w-32 motion-reduce:animate-none" />
        <Skeleton className="h-24 w-full motion-reduce:animate-none" />
      </div>
    );
  }
  if (models.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
        <AgentMark size={56} welcoming />
        <div className="text-sm font-medium">{t("panel.noModel")}</div>
        <p className="text-muted-foreground text-xs">{t("drama.contact")}</p>
      </div>
    );
  }
  const emptyCopy: AgentEmptyCopy = {
    title: t("drama.title"),
    subtitle: t("drama.subtitle"),
    starters: [
      {
        icon: BookOpenText,
        label: t("drama.outline"),
        text: t("drama.read"),
        description: t("drama.read"),
      },
      {
        icon: FilePen,
        label: t("drama.cliffhanger"),
        text: t("drama.ending"),
        description: t("drama.ending"),
      },
      {
        icon: Clapperboard,
        label: t("drama.storyboard"),
        text: t("drama.check"),
        description: t("drama.check"),
      },
    ],
    hint: null,
  };
  return (
    <AgentPanel
      variant="embedded"
      branded
      label={t("drama.label")}
      ctl={ctl}
      models={models}
      selection={NO_NODES}
      nodes={NO_NODES}
      refNodes={NO_NODES}
      emptyCopy={emptyCopy}
    />
  );
}
