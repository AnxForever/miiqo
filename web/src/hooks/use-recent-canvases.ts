import { useEffect, useState } from "react";

import { getCanvasList } from "@/api/canvas";
import type { CanvasListItemDto } from "@/api/canvas/type";

/**
 * 侧栏和个人中心的最近画布。调用者可单独重试失败的请求。
 * 请求失败的提示由拦截器统一弹，这里不重复提示。
 * @param limit 最多取几张
 * @returns items 按最近更新排序，加载时保留已显示的结果，侧栏首次加载时显示骨架屏
 */
export function useRecentCanvases(
  limit: number,
  keyword = "",
): {
  items: CanvasListItemDto[];
  loading: boolean;
  failed: boolean;
  reload: () => void;
} {
  const [items, setItems] = useState<CanvasListItemDto[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{ key: string; failed: boolean } | null>(null);
  const key = limit + "-" + attempt + "-" + keyword;

  useEffect(() => {
    let active = true;
    getCanvasList({ page: 1, page_size: limit, ...(keyword ? { keyword } : {}) })
      .then((result) => {
        if (!active) return;
        setItems(Array.isArray(result?.items) ? result.items : []);
        setSettled({ key, failed: false });
      })
      .catch(() => {
        if (active) setSettled({ key, failed: true });
      });
    return () => {
      active = false;
    };
  }, [limit, key, keyword]);

  return {
    items,
    loading: settled?.key !== key,
    failed: settled?.key === key && settled.failed,
    reload: () => setAttempt((n) => n + 1),
  };
}
