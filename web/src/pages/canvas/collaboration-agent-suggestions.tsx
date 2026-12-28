import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, LoaderCircle, RefreshCw, X } from "lucide-react";
import {
  decideCanvasAgentSuggestion,
  listCanvasAgentSuggestions,
  type CanvasAgentSuggestion,
} from "@/api/canvas/collaboration";
import monitor from "@/assets/auth/monitor.webp";
import sleep from "@/assets/auth/sleep.webp";
import { ConflictComparison } from "@/components/canvas-editor/conflict-comparison";
import { DialogSession } from "@/components/dialog-session";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CanvasVersion } from "@/utils/canvas/collaboration-version";
import { ApiError } from "@/utils/requests/request";

type Props = {
  canvasId: string;
  epoch: CanvasVersion;
  open: boolean;
  setOpen: (open: boolean) => void;
  onApply: () => void;
  labels?: ReadonlyMap<string, string>;
  locate?: (id: string) => boolean;
};

export function CollaborationAgentSuggestions(props: Props) {
  const { canvasId, epoch, open, setOpen } = props;
  const { t } = useTranslation(["collab", "common"]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        variant="chrome"
        className="flex max-h-[min(91dvh,760px)] min-w-0 flex-col gap-0 p-0 motion-reduce:animate-none sm:max-w-2xl"
      >
        <DialogHeader className="border-chrome-border from-status-running/10 relative shrink-0 gap-1 border-b bg-linear-to-r to-transparent py-4 pr-12 pl-20">
          <img
            src={monitor}
            alt=""
            draggable={false}
            className="absolute top-1/2 left-4 size-13 -translate-y-1/2 object-contain motion-safe:animate-in motion-safe:zoom-in-90"
          />
          <DialogTitle className="text-lg font-semibold tracking-tight text-balance">
            {t("common:brand.coSuggestions")}
          </DialogTitle>
          <DialogDescription className="text-xs">{t("suggestions.description")}</DialogDescription>
        </DialogHeader>
        <DialogSession open={open}>
          <SuggestionList key={JSON.stringify([canvasId, epoch])} {...props} />
        </DialogSession>
      </DialogContent>
    </Dialog>
  );
}

type Notice = "read" | "changed" | "denied" | "failed" | "applied" | "dismissed";

function SuggestionList({ canvasId, epoch, open, setOpen, onApply, labels, locate }: Props) {
  const { t } = useTranslation(["collab", "common"]);
  const [items, setItems] = useState<CanvasAgentSuggestion[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<{ id: string; apply: boolean } | null>(null);
  const [message, setMessage] = useState<Notice | null>(null);
  const request = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const reload = (notice: Notice | null = null) => {
    setMessage(notice);
    setItems(null);
    setAttempt((n) => n + 1);
  };
  useEffect(() => {
    if (!open) return;
    const scope = new AbortController();
    request.current = scope;
    void listCanvasAgentSuggestions(canvasId, epoch, scope.signal).then(
      (result) => {
        if (!scope.signal.aborted) setItems(result ?? []);
      },
      () => {
        if (!scope.signal.aborted) setMessage("read");
      },
    );
    return () => scope.abort();
  }, [canvasId, epoch, attempt, open]);

  const decide = async (item: CanvasAgentSuggestion, apply: boolean) => {
    const scope = request.current;
    if (!open || !scope || scope.signal.aborted || sending.current || (apply && !item.available))
      return;
    sending.current = true;
    setBusy({ id: item.id, apply });
    setMessage(null);
    try {
      const result = await decideCanvasAgentSuggestion(canvasId, epoch, item, apply);
      if (scope.signal.aborted) return;
      setItems((current) => current?.filter((entry) => entry.id !== item.id) ?? null);
      setMessage(result.status);
      if (result.status === "applied") onApply();
    } catch (error) {
      if (scope.signal.aborted) return;
      if (error instanceof ApiError && error.status === 409) {
        reload("changed");
      } else if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        setItems(null);
        setMessage("denied");
      } else setMessage("failed");
    } finally {
      sending.current = false;
      if (!scope.signal.aborted) setBusy(null);
    }
  };
  const unavailable = message === "read" || message === "denied";
  return (
    <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain p-3 text-sm sm:p-4">
      {message && (
        <div
          role={unavailable || message === "failed" ? "alert" : "status"}
          className="bg-chrome-hover flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px]"
        >
          {message === "read" ? t("common:brand.coReadError") : t(`suggestions.${message}`)}
          {unavailable && (
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={!open}
              onClick={() => reload()}
            >
              <RefreshCw />
              {t("suggestions.refresh")}
            </Button>
          )}
        </div>
      )}
      {!items && !unavailable && (
        <p
          className="text-muted-foreground flex items-center justify-center gap-2 py-8"
          role="status"
        >
          <LoaderCircle className="size-4 motion-safe:animate-spin" />
          {t("suggestions.loading")}
        </p>
      )}
      {items?.length === 0 && (
        <div className="grid justify-items-center gap-2 py-6">
          <img
            src={sleep}
            alt=""
            className="size-20 object-contain motion-safe:animate-in motion-safe:fade-in"
          />
          <p>{t("suggestions.empty")}</p>
        </div>
      )}
      {items?.map((item) => (
        <section
          key={item.id}
          aria-busy={busy?.id === item.id}
          className="bg-chrome-hover ring-chrome-border grid min-w-0 gap-3 rounded-2xl p-3 ring-1 sm:p-4"
        >
          {!item.available && (
            <p className="text-muted-foreground text-xs">{t("suggestions.unavailable")}</p>
          )}
          {item.fields.map(({ recordId, field, current, proposed }) => (
            <ConflictComparison
              key={JSON.stringify([recordId, field])}
              suggestion
              row={{ kind: "node", id: recordId, field, latest: current, mine: proposed }}
              label={labels?.get(recordId)}
              locatingDisabled={!!busy}
              onLocate={
                open && item.available && locate
                  ? () => {
                      const found = locate(recordId);
                      if (found) setOpen(false);
                      return found;
                    }
                  : undefined
              }
            />
          ))}
          <div className="flex flex-wrap justify-end gap-2 max-sm:grid max-sm:grid-cols-1">
            <Button
              variant="outline"
              className="h-9 rounded-full"
              disabled={!open || !!busy}
              onClick={() => void decide(item, false)}
            >
              {busy?.id === item.id && !busy.apply ? (
                <LoaderCircle className="motion-safe:animate-spin" />
              ) : (
                <X />
              )}
              {t("suggestions.dismiss")}
            </Button>
            <Button
              className="h-9 rounded-full"
              disabled={!open || !!busy || !item.available}
              onClick={() => void decide(item, true)}
            >
              {busy?.id === item.id && busy.apply ? (
                <LoaderCircle className="motion-safe:animate-spin" />
              ) : (
                <Check />
              )}
              {t("suggestions.apply")}
            </Button>
          </div>
        </section>
      ))}
    </div>
  );
}
