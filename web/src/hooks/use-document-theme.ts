import { useLayoutEffect } from "react";

const counts = new Map<string, number>();

/**
 * 把工作区主题类挂到 documentElement 上，让挂载在 body 下的 Portal 浮层
 * （Dialog、Popover、Select、DropdownMenu、Tooltip、Toaster 等）也能拿到对应主题变量。
 * 采用引用计数，避免多个页面共用同一主题类时在路由切换瞬间被旧页面提前摘掉。
 */
export function useDocumentThemeClass(className: string) {
  useLayoutEffect(() => {
    const next = (counts.get(className) ?? 0) + 1;
    counts.set(className, next);
    if (next === 1) {
      document.documentElement.classList.add(className);
    }
    return () => {
      const remaining = (counts.get(className) ?? 1) - 1;
      if (remaining <= 0) {
        counts.delete(className);
        document.documentElement.classList.remove(className);
      } else {
        counts.set(className, remaining);
      }
    };
  }, [className]);
}
