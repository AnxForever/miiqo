import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { derivePendingPhase, normalizeProgress } from "@/utils/tasks/node-view";
import { selectedTake } from "@/utils/marketing/script";
import { angleName } from "@/utils/marketing/options";

import { quoteMarketing } from "@/api/marketing";
import type { AngleOption, Project, Round, Script } from "@/api/marketing/type";
import { useMarketingStore } from "@/store/marketing";
import { useWorkbenchStore } from "@/store/marketing-workbench";
import { useTasksStore } from "@/store/tasks";
import { marketingNodeId } from "@/utils/marketing/task-node";
import { shotIndexAt } from "@/utils/marketing/workbench";
import { isActiveStatus } from "@/utils/tasks/status";

/** 实时任务优先。重出时上一次成功的进度不属于本次任务。 */
export function useRenderProgress(script: Script | null) {
  const { t } = useTranslation("home");
  const nodeId = script?.status === "rendering" ? marketingNodeId(script.id) : "";
  const live = useTasksStore((state) =>
    nodeId
      ? Object.values(state.tasks).find(
          (task) => task.node_id === nodeId && isActiveStatus(task.status),
        )
      : undefined,
  );
  const last = script?.takes.at(-1);
  // 这里不展示耗时，按任务状态确定阶段即可。
  const pending = live ? derivePendingPhase(live, 0) : null;
  const phase =
    pending?.phase ??
    (last?.status === "pending"
      ? "queued"
      : last?.status === "finalizing"
        ? "finalizing"
        : "running");
  const progress = pending
    ? pending.phase === "running"
      ? pending.progress
      : null
    : last?.status === "running" || last?.status === "queued"
      ? normalizeProgress(last.progress)
      : null;
  const title =
    phase === "queued"
      ? t("generation:pending.queued")
      : phase === "finalizing"
        ? t("generation:pending.saving.video")
        : t("marketingPage.rendering");
  return { phase, progress, title };
}

/** 播放器与检查器从同一份选择计算封面、地址、序号和下载名。 */
export function useSelectedOutput(project: Project, script: Script | null, angles: AngleOption[]) {
  const { t } = useTranslation("home");
  const selected = useWorkbenchStore((state) => state.take);
  const { takes, index, output } = selectedTake(script, selected);
  const fileName = script
    ? `${project.title}-${angleName(script.angle, angles)}-${index + 1}.mp4`
    : `${project.title}-${t("marketingPage.referenceFileSuffix")}.mp4`;
  const label =
    script && takes.length > 1
      ? t("marketingPage.downloadTake", { number: index + 1 })
      : t(script ? "marketingPage.downloadFinal" : "marketingPage.download");
  return { takes, index, output, fileName, label };
}

/**
 * 当前播到第几镜：没在播且停在开头时为 -1（不高亮任何一镜）。
 * 只在镜头下标变化时触发重绘，播放过程中检查器不会每帧重渲。
 */
export function useCurrentShot(shots: readonly { start: number; end: number }[]): number {
  return useWorkbenchStore((state) =>
    state.playing || state.time > 0 ? shotIndexAt(shots, state.time) : -1,
  );
}

/** 重写跟拍版的积分：拆解有改动时按本轮设置问一次预估，没问到就不显示数字 */
export function useRefollowCost(project: Project, round: Round): number | null {
  const [cost, setCost] = useState<number | null>(null);
  const dirty = round.reverseDirty;
  useEffect(() => {
    if (!dirty) return;
    let alive = true;
    quoteMarketing({ projectId: project.id, hasRef: true, settings: round.settings })
      .then((quote) => {
        if (alive) setCost(quote.steps.find((item) => item.step === "follow")?.credits ?? null);
      })
      .catch(() => alive && setCost(null));
    return () => {
      alive = false;
    };
  }, [dirty, project.id, round.settings]);
  return dirty ? cost : null;
}

/** 当前轮次与选中的脚本（选中原片时 script 为 null） */
export function useWorkbenchTarget(projectId: string) {
  const roundId = useWorkbenchStore((state) => state.roundId);
  const selection = useWorkbenchStore((state) => state.selection);
  const round = useMarketingStore((state) =>
    state.projects[projectId]?.rounds.find((item) => item.id === roundId),
  );
  const script =
    round && selection && selection !== "ref"
      ? (round.scripts.find((item) => item.id === selection) ?? null)
      : null;
  return { round, selection, script };
}
