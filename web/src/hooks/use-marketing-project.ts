import { useEffect, useState } from "react";

import { getMarketingProject } from "@/api/marketing";
import type { Project } from "@/api/marketing/type";
import { useMarketingStore } from "@/store/marketing";

/**
 * 一个营销项目的详情：读本地缓存，打开页面时拉一次，之后靠 WebSocket 推送并进缓存；
 * 页面开着期间登记为「正在看」，断线重连后会重新拉详情对账。
 * @param id 项目 ID
 * @returns project 详情；status 加载状态（拉失败显示「项目不存在或加载失败」）；reload 重新拉
 */
export function useMarketingProject(id: string | undefined) {
  const project: Project | undefined = useMarketingStore((state) =>
    id ? state.projects[id] : undefined,
  );
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const status = project ? "ready" : !id || failed === id ? "error" : "loading";
  useEffect(() => {
    if (!id) return;
    let active = true;
    const stop = useMarketingStore.getState().watch(id);
    getMarketingProject(id)
      .then((next) => {
        if (!active) return;
        useMarketingStore.getState().setProject(next);
        setFailed(null);
      })
      .catch(() => {
        if (active) setFailed(id);
      });
    return () => {
      active = false;
      stop();
    };
  }, [id, attempt]);

  return {
    project,
    status,
    reload: () => {
      setFailed(null);
      setAttempt((n) => n + 1);
    },
  };
}
