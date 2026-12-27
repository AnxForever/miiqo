import { useEffect, useRef, useState } from "react";
import { AtSign } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { CanvasMention } from "@/api/canvas/collaboration";
import type { CanvasMentionsAdapter } from "@/components/canvas-workbench/canvas-session";
import { ChromeButton } from "@/components/canvas/chrome/chrome";
import { ApiError } from "@/utils/requests/request";
import { getCurrentUserId } from "@/utils/storage/user-id";
import type { CanvasVersion } from "@/utils/canvas/collaboration-version";

function readCursor(key: string) {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

export type MentionTarget = CanvasMention & { onSeen: () => void };
type Props = {
  canvasId: string;
  epoch: CanvasVersion;
  open: (id: string) => void;
  adapter: CanvasMentionsAdapter;
  locate?: (id: string) => boolean;
  /** 支持评论定位的工作台在目标评论挂载后确认已读。 */
  onTarget?: (target: MentionTarget) => void;
};

/** 已读游标只属于当前账号、画布和协作代数。 */
export function CanvasMentionNotice(props: Props) {
  const key = JSON.stringify(["canvas-mention", getCurrentUserId(), props.canvasId, props.epoch]);
  return <MentionInbox key={key} storageKey={key} {...props} />;
}

function MentionInbox({
  storageKey,
  adapter,
  open,
  locate,
  onTarget,
}: Props & { storageKey: string }) {
  const { t } = useTranslation("collab");
  const [items, setItems] = useState<CanvasMention[]>([]);
  const cursor = useRef<string>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    cursor.current = readCursor(storageKey);
    let loading = false;
    const load = () => {
      if (loading || controller.signal.aborted || document.visibilityState !== "visible") return;
      const after = cursor.current;
      loading = true;
      void adapter
        .list(after, controller.signal)
        .then(({ items: next }) => {
          if (!controller.signal.aborted && cursor.current === after) setItems(next);
        })
        .catch((error: unknown) => {
          if (
            !controller.signal.aborted &&
            error instanceof ApiError &&
            ([401, 403, 404].includes(error.status ?? 0) || error.code === 30018)
          )
            setItems([]);
        })
        .finally(() => {
          loading = false;
        });
    };
    const sync = (event: StorageEvent) => {
      if (event.key !== storageKey) return;
      cursor.current = event.newValue ?? undefined;
      setItems([]);
      load();
    };
    load();
    const timer = window.setInterval(load, 5000);
    document.addEventListener("visibilitychange", load);
    window.addEventListener("focus", load);
    window.addEventListener("storage", sync);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener("focus", load);
      window.removeEventListener("storage", sync);
    };
  }, [adapter, storageKey]);

  const first = items[0];
  if (!first) return null;
  const label = items.length === 20 ? "20+" : String(items.length);
  const visit = () => {
    if (locate && !locate(first.nodeId)) {
      toast.info(t("comments.noNode"));
      return;
    }
    const after = cursor.current;
    const onSeen = () => {
      // 另一标签页可能已经读到了更晚的评论。
      if (cursor.current !== after) return;
      cursor.current = first.id;
      setItems((current) => current.filter((item) => item.id !== first.id));
      try {
        localStorage.setItem(storageKey, first.id);
      } catch {
        // 禁用本地存储时，当前页面仍可继续查看后续提及。
      }
    };
    onTarget?.({ ...first, onSeen });
    open(first.nodeId);
    if (!onTarget) onSeen();
  };
  return (
    <ChromeButton
      aria-label={t("workbench.mentionsCount", { label })}
      title={t("workbench.mentions")}
      onClick={visit}
      className="bg-orange-400/12 text-foreground"
    >
      <AtSign />
      <span className="text-xs font-semibold tabular-nums">{label}</span>
    </ChromeButton>
  );
}
