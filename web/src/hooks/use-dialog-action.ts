import { useRef, useState } from "react";

/** 弹窗内的所有操作共用一个同步锁，防止同一帧内重复提交、切换目标或按 Esc 关闭。 */
export function useDialogAction<Action extends string>(onClose: () => void) {
  const locked = useRef(false);
  const [pending, setPending] = useState<Action | null>(null);
  const close = () => {
    if (!locked.current) onClose();
  };
  const run = async (action: Action, submit: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setPending(action);
    try {
      await submit();
    } finally {
      locked.current = false;
      setPending(null);
    }
  };

  return { pending, run, close };
}
