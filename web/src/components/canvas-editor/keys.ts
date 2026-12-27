/** 修饰键在提示里的写法：Mac 上是 ⌘，其余是 Ctrl */
export const MOD =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

export function isCanvasShortcutBusy(event: KeyboardEvent) {
  return event.isComposing || isCanvasInputTarget(event.target);
}

export function isCanvasInputTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
    return true;
  return !!target.closest(
    "[role=dialog], [role=menu], [role=listbox], [role=combobox], [data-slot=shot-strip]",
  );
}

/** Esc 在不同焦点上的处理：浮层自己关、输入框失焦、画布取消选中 */
export type EscapeTargetKind = "overlay" | "editable" | "canvas";

/**
 * 判断 Esc 应该由谁处理：
 * - 弹窗、菜单、列表里：交给浮层自己关闭，画布不抢；
 * - 输入框、可编辑区域里：先失焦，不清空内容，也不取消选中；
 * - 画布上：取消节点和连线选中。
 */
export function escapeTargetKind(target: EventTarget | null): EscapeTargetKind {
  if (!target || typeof target !== "object") return "canvas";
  const element = target as {
    closest?: (selector: string) => Element | null;
    isContentEditable?: boolean;
    tagName?: string;
  };
  if (typeof element.closest === "function") {
    if (element.closest("[role=dialog], [role=menu], [role=listbox], [role=combobox]"))
      return "overlay";
  }
  if (
    element.isContentEditable ||
    (typeof element.tagName === "string" &&
      ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName))
  )
    return "editable";
  return "canvas";
}
