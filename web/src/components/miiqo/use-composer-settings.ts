import { useEffect, useEffectEvent, useState } from "react";

import type { useReferences } from "./references";

/** 拖入页面或直接粘贴也走文件选择器的校验。弹窗打开时，交给当前弹窗处理。 */
export function useFileInput(active: boolean, add: ReturnType<typeof useReferences>["add"]) {
  const [drag, setDrag] = useState(false);
  const accept = useEffectEvent((files: FileList) => {
    void add(Array.from(files));
  });
  useEffect(() => {
    if (!active) return;
    const enabled = () => !document.querySelector('[role="dialog"]');
    const paste = (e: ClipboardEvent) => {
      if (!enabled() || e.defaultPrevented || !e.clipboardData?.files.length) return;
      e.preventDefault();
      accept(e.clipboardData.files);
    };
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      if (enabled()) setDrag(true);
    };
    const clear = () => setDrag(false);
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) clear();
    };
    const drop = (e: DragEvent) => {
      clear();
      if (e.defaultPrevented || !e.dataTransfer?.files.length) return;
      e.preventDefault();
      if (enabled()) accept(e.dataTransfer.files);
    };
    window.addEventListener("paste", paste);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("paste", paste);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", drop);
    };
  }, [active]);
  return active && drag;
}
