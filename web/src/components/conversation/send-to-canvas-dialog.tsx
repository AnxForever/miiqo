import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Check, ChevronRight, Film, Loader2, Music, Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { importCanvasResults } from "@/api/canvas";
import type { CanvasListItemDto } from "@/api/canvas/type";
import { CanvasCover } from "@/components/home/canvas-cover";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useRecentCanvases } from "@/hooks/use-recent-canvases";
import { cn } from "@/lib/utils";
import type { CanvasResult } from "@/utils/conversation/send-to-canvas";
import { formatCanvasTime } from "@/utils/home/home";
import { ApiError } from "@/utils/requests/request";

const LIMIT = 20;
const ROW =
  "hover:bg-muted focus-visible:ring-ring/60 flex w-full items-center gap-3 rounded-xl p-2 text-left outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60";

function Thumbnail({ result }: { result: CanvasResult }) {
  const { output } = result;
  if (output.media_type === "audio") return <Music className="size-5" />;
  if (output.media_type === "video") return <Film className="size-5" />;
  return <img src={output.url} alt="" className="size-full object-cover" />;
}

/** 只在打开时加载最近画布。失败保留当前选择，创建与追加共用单次提交锁。 */
export function SendToCanvasDialog({
  recordId,
  title,
  results,
  onClose,
}: {
  recordId: string;
  title: string;
  results: CanvasResult[];
  onClose: () => void;
}) {
  const { t } = useTranslation("generation");
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const keyword = useDebouncedValue(query.trim(), 200);
  const { items, loading, failed, reload } = useRecentCanvases(10, keyword);
  const [selected, setSelected] = useState(() => results.slice(0, LIMIT));
  const [sending, setSending] = useState<string | null>(null);
  const lock = useRef(false);
  const busy = sending !== null;
  const disabled = busy || selected.length === 0;
  const searching = loading || query.trim() !== keyword;
  const name = title.trim() || t("sendCanvas.untitled");

  async function send(target?: CanvasListItemDto) {
    if (lock.current || !selected.length) return;
    lock.current = true;
    setSending(target?.id ?? "new");
    try {
      const id = await importCanvasResults(
        recordId,
        selected,
        target ? { id: target.id } : { title: name },
      );
      onClose();
      const open = () => void navigate(`/canvas/${id}`);
      if (!target) open();
      else
        toast.success(t("sendCanvas.sent", { title: target.title || t("sendCanvas.untitled") }), {
          action: { label: t("sendCanvas.open"), onClick: open },
        });
    } catch (error) {
      // 请求层展示错误。目标刚被删除时刷新列表，其他错误可以原地重试。
      if (error instanceof ApiError && error.code === 30001) reload();
      lock.current = false;
      setSending(null);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !lock.current) onClose();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        className="max-h-[min(88dvh,42rem)] grid-cols-1 gap-3 overflow-y-auto rounded-3xl p-5 sm:max-w-[27rem]"
        aria-busy={busy}
      >
        <div className="flex items-center gap-3 pr-7">
          {results.length === 1 && (
            <span className="bg-muted grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl">
              <Thumbnail result={results[0]!} />
            </span>
          )}
          <div className="min-w-0">
            <DialogTitle>{t("record.sendToCanvas")}</DialogTitle>
            <DialogDescription className="mt-1 text-xs">
              {results.length > LIMIT
                ? t("sendCanvas.limit", { selected: selected.length, max: LIMIT })
                : t("sendCanvas.summary", { selected: selected.length })}
            </DialogDescription>
          </div>
        </div>
        {results.length > 1 && (
          <div className="flex min-w-0 gap-2 overflow-x-auto px-1 py-1.5">
            {results.map((result, i) => {
              const checked = selected.includes(result);
              return (
                <button
                  type="button"
                  key={`${result.taskId}:${result.outputIndex}`}
                  aria-pressed={checked}
                  disabled={busy || (!checked && selected.length >= LIMIT)}
                  aria-label={t("sendCanvas.select", { index: i + 1 })}
                  className={cn(
                    "bg-muted relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl outline-offset-2 disabled:opacity-50",
                    checked
                      ? "ring-foreground ring-offset-popover ring-2 ring-offset-2"
                      : "opacity-60",
                  )}
                  onClick={() =>
                    setSelected((current) =>
                      results.filter((item) =>
                        item === result ? !current.includes(item) : current.includes(item),
                      ),
                    )
                  }
                >
                  <Thumbnail result={result} />
                  {checked && (
                    <span className="bg-foreground text-background absolute right-1 bottom-1 grid size-4 place-items-center rounded-full">
                      <Check className="size-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        <button
          className={cn(ROW, "bg-muted/60 hover:bg-muted")}
          type="button"
          disabled={disabled}
          onClick={() => void send()}
        >
          <span className="bg-foreground text-background grid size-10 shrink-0 place-items-center rounded-xl">
            {sending === "new" ? (
              <Loader2 className="size-5 motion-safe:animate-spin" />
            ) : (
              <Plus className="size-5" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{t("sendCanvas.create")}</span>
            <span className="text-muted-foreground mt-0.5 block truncate text-xs" dir="auto">
              {name}
            </span>
          </span>
          <ChevronRight className="text-muted-foreground size-4" />
        </button>
        <div className="relative">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            maxLength={100}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={busy}
            aria-label={t("sendCanvas.search")}
            placeholder={t("sendCanvas.search")}
            className="h-10 rounded-xl pl-9"
          />
        </div>
        <div className="text-muted-foreground px-1 text-xs font-medium">
          {keyword ? t("sendCanvas.results") : t("sendCanvas.recent")}
        </div>
        <div
          className="-mt-1 max-h-[min(36dvh,18rem)] min-w-0 overflow-y-auto overscroll-contain px-0.5"
          aria-live="polite"
        >
          {searching ? (
            <p role="status" className="text-muted-foreground py-5 text-center text-sm">
              {t("sendCanvas.loading")}
            </p>
          ) : failed ? (
            <Button variant="outline" className="w-full" onClick={reload}>
              {t("sendCanvas.retry")}
            </Button>
          ) : !items.length ? (
            <p className="text-muted-foreground px-2 py-4 text-center text-sm">
              {keyword ? t("sendCanvas.noMatch") : t("sendCanvas.empty")}
            </p>
          ) : (
            items.map((item) => (
              <button
                type="button"
                key={item.id}
                disabled={disabled}
                className={ROW}
                onClick={() => void send(item)}
              >
                <span className="bg-muted relative block h-10 w-14 shrink-0 overflow-hidden rounded-lg">
                  <CanvasCover id={item.id} coverUrl={item.coverUrl} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium" dir="auto">
                    {item.title || t("sendCanvas.untitled")}
                  </span>
                  <span className="text-muted-foreground mt-0.5 block text-xs">
                    {formatCanvasTime(item.updatedAt)}
                  </span>
                </span>
                {sending === item.id ? (
                  <Loader2 className="size-4 motion-safe:animate-spin" />
                ) : (
                  <ChevronRight className="text-muted-foreground size-4" />
                )}
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
