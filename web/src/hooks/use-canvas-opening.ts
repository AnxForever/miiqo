import { useCallback, useEffect, useState } from "react";

import { getCanvas } from "@/api/canvas";
import { draftStore } from "@/utils/canvas/draft-idb";
import {
  loadCanvasForEditing,
  loadCanvasPreview,
  type OpenedCanvas,
} from "@/utils/canvas/open-canvas";
import { getCurrentUserId } from "@/utils/storage/user-id";

import type { CanvasLockStatus } from "./use-canvas-lock";

/**
 * 按编辑锁的结果打开画布：
 * - held：读云端，再和本地草稿对账（和以前一样）
 * - waiting：只读预览，只读云端、不碰草稿
 * - checking：什么都不做，等锁的结果
 *
 * 从只读转成可编辑时要重新拉一份：对方在这期间可能刚存过盘，手上这份已经旧了，
 * 拿旧版本号去保存会直接撞 409。mountSeq 每次加载完加一，页面把它拼进 key 就能强制重挂编辑器。
 */
export function useCanvasOpening(canvasId: string | undefined, status: CanvasLockStatus) {
  const [attempt, setAttempt] = useState(0);
  const [session, setSession] = useState({
    canvasId,
    status,
    opened: null as OpenedCanvas | null,
    mountSeq: 0,
    editable: false,
    error: false,
  });
  // 只读与编辑之间切换时保留现有画面。换画布时不能短暂露出上个项目的错误或内容。
  if (session.canvasId !== canvasId || session.status !== status) {
    setSession({
      ...session,
      canvasId,
      status,
      opened: session.canvasId === canvasId ? session.opened : null,
      error: false,
      editable: false,
    });
  }
  const { opened, mountSeq, editable, error } = session;
  const retry = useCallback(() => {
    setSession((previous) => ({ ...previous, error: false }));
    setAttempt((n) => n + 1);
  }, []);
  const replace = useCallback((value: OpenedCanvas) => {
    setSession((previous) => ({
      ...previous,
      opened: value,
      editable: previous.status === "held",
      error: false,
      mountSeq: previous.mountSeq + 1,
    }));
  }, []);

  // 升为编辑时先保留只读画面，直到最新版本和草稿都已就绪。
  const hasCanvas = !!opened && opened.canvas.id === canvasId;
  const preview = status === "waiting";
  const needsLoad = status === "held" || (preview && !hasCanvas);
  useEffect(() => {
    if (!canvasId || !needsLoad) return;
    let active = true;
    const userId = getCurrentUserId();
    const request = preview
      ? loadCanvasPreview({ canvasId, getCanvas })
      : loadCanvasForEditing({
          canvasId,
          userId,
          getCanvas,
          // 换页或让出编辑权之后，旧请求不可再读取或清理另一页的草稿。
          loadDraft: (user, id) => (active ? draftStore.load(user, id) : Promise.resolve(null)),
          removeDraft: (id) =>
            active && userId ? draftStore.remove(userId, id) : Promise.resolve(),
        });
    void request
      .then((value) => {
        if (active) replace(value);
      })
      .catch(() => {
        if (active) setSession((previous) => ({ ...previous, error: true }));
      });
    return () => {
      active = false;
    };
  }, [canvasId, needsLoad, preview, attempt, replace]);

  return { opened, error, retry, mountSeq, readOnly: status !== "held" || !editable, replace };
}
