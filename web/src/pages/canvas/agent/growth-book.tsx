import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useReactFlow } from "@xyflow/react";
import {
  BookHeart,
  Check,
  ChevronDown,
  Circle,
  CircleAlert,
  CircleCheck,
  CornerDownLeft,
  Eraser,
  LocateFixed,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { getGrowthBook, updateGrowthBook } from "@/api/agent";
import type {
  GrowthBook,
  GrowthPreference,
  GrowthMethod,
  GrowthUpdate,
  GrowthScope,
  GrowthTopic,
  GrowthReport,
  GrowthOutput,
} from "@/api/agent/type";
import type { CanvasNode } from "@/types";
import { formatDate } from "@/i18n/format";
import { getCurrentLocale } from "@/i18n/current";
import { serializeChip } from "@/utils/agent/chips";
import { Button } from "@/components/ui/button";
import { DialogSession } from "@/components/dialog-session";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useFocusNode } from "@/components/canvas-editor/use-focus-node";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DURATION, EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Greeting } from "./reader-tools";
import { AGENT_ICON_BTN } from "./styles";

type Props = {
  canvasId: string;
  open: boolean;
  onClose: () => void;
  onPrompt: (text: string) => void;
};
type Draft = Extract<GrowthUpdate, { action: "save" }>;
type Edit =
  | Draft
  | { action: "forget"; topic: GrowthTopic; scope: GrowthScope; name: string }
  | { action: "forget_method"; method: string; name: string };
const topics: GrowthTopic[] = [
  "story",
  "camera",
  "visual",
  "performance",
  "rhythm",
  "sound",
  "workflow",
];
const keyOf = (p: { scope: GrowthScope; topic: GrowthTopic }) => p.scope + "-" + p.topic;
const subtle = "text-muted-foreground text-xs leading-5";
const actions = "flex flex-wrap items-center justify-end gap-2";
const optionClass =
  "hover:bg-chrome-hover text-muted-foreground aria-pressed:text-foreground aria-pressed:bg-foreground/8 focus-visible:ring-node-ring/60 min-h-8 rounded-lg px-2.5 text-[13px] outline-none focus-visible:ring-2";

/** 保留正文直到关闭动画结束，重新打开或切换画布时重新取数。 */
export function GrowthBookDialog({ open, canvasId, onClose, onPrompt }: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent
        variant="chrome"
        showCloseButton={false}
        className="max-h-[min(86dvh,730px)] w-[min(590px,96vw)] max-w-[96vw] gap-0 p-0 sm:max-w-none"
      >
        <DialogSession open={open}>
          <Journal
            key={canvasId}
            canvasId={canvasId}
            onClose={onClose}
            onPrompt={(text) => {
              onClose();
              onPrompt(text);
            }}
          />
        </DialogSession>
      </DialogContent>
    </Dialog>
  );
}

function Journal({ canvasId, onPrompt, onClose }: Omit<Props, "open">) {
  const { t } = useTranslation("agent");
  const [book, setBook] = useState<GrowthBook>();
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<Edit>();
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reload, setReload] = useState(0);
  const [tab, setTab] = useState("prefs");
  const request = useRef<AbortController | null>(null);
  const locked = useRef(false);
  const reduce = useReducedMotion();
  useEffect(() => {
    const ticket = new AbortController();
    request.current = ticket;
    void getGrowthBook(canvasId)
      .then((data) => {
        if (!ticket.signal.aborted) setBook(data);
      })
      .catch(() => {
        if (!ticket.signal.aborted) setBook(undefined);
      })
      .finally(() => {
        if (!ticket.signal.aborted) setLoading(false);
      });
    return () => ticket.abort();
  }, [canvasId, reload]);
  const refresh = () => {
    setLoading(true);
    setReload((n) => n + 1);
  };
  const cancel = () => {
    setEdit(undefined);
    setConflict(false);
  };
  const save = async () => {
    if (!edit || !book || locked.current || loading || conflict) return;
    const payload: GrowthUpdate =
      edit.action === "save"
        ? { ...edit, value: edit.value.trim() }
        : edit.action === "forget"
          ? { action: "forget", topic: edit.topic, scope: edit.scope }
          : { action: "forget_method", method: edit.method };
    const ticket = request.current;
    locked.current = true;
    setSaving(true);
    try {
      const next = await updateGrowthBook(canvasId, { ...payload, revision: book.revision });
      if (!ticket || ticket.signal.aborted || ticket !== request.current) return;
      setBook(next);
      cancel();
      toast.success(t(edit.action === "save" ? "growth.saved" : "growth.forgot"));
    } catch (error) {
      if (
        ticket &&
        !ticket.signal.aborted &&
        ticket === request.current &&
        (error as { status?: number })?.status === 409
      ) {
        setConflict(true);
        refresh();
      }
    } finally {
      locked.current = false;
      setSaving(false);
    }
  };
  return (
    <div className="bg-panel/95 flex max-h-[min(86dvh,730px)] min-h-0 flex-col text-sm">
      <header className="flex shrink-0 items-center gap-2 px-4 pt-5 pb-3 sm:px-6">
        <Greeting />
        <div className="min-w-0 flex-1">
          <DialogTitle className="text-lg font-semibold tracking-tight">
            {t("growth.title")}
          </DialogTitle>
          <DialogDescription className={cn(subtle, "mt-1 tabular-nums")}>
            {book
              ? t("growth.summary", {
                  count: book.preferences.length,
                  active: book.methods.filter((m) => m.active).length,
                })
              : t(loading ? "growth.load" : "growth.failed")}
          </DialogDescription>
        </div>
        <button
          type="button"
          className={AGENT_ICON_BTN}
          aria-label={t("growth.refresh")}
          disabled={!!edit || loading}
          onClick={refresh}
        >
          <RefreshCw className={loading ? "motion-safe:animate-spin" : ""} />
        </button>
        <DialogClose className={AGENT_ICON_BTN} aria-label={t("growth.close")}>
          <X />
        </DialogClose>
      </header>
      {edit ? (
        <EditPage
          edit={edit}
          setEdit={setEdit}
          book={book}
          disabled={saving || loading}
          saving={saving}
          conflict={conflict}
          onResolve={() => {
            if (edit.action === "save") setConflict(false);
            else cancel();
          }}
          onCancel={cancel}
          onSave={() => void save()}
          onRetry={refresh}
        />
      ) : !book ? (
        <div className="grid min-h-44 place-items-center px-6">
          {loading ? (
            <BookHeart
              aria-label={t("growth.load")}
              className="text-muted-foreground size-5 motion-safe:animate-pulse"
            />
          ) : (
            <Button variant="outline" onClick={refresh}>
              {t("growth.retry")}
            </Button>
          )}
        </div>
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="min-h-0 gap-0">
          <TabsList
            aria-label={t("growth.title")}
            variant="line"
            className="border-chrome-border h-auto w-full shrink-0 gap-1 rounded-none border-b px-2 sm:px-5"
          >
            {(["prefs", "methods", "recent"] as const).map((key) => (
              <TabsTrigger
                key={key}
                value={key}
                className="min-h-10 min-w-0 flex-1 px-1 text-[13px]"
              >
                {t(`growth.${key}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          <motion.div
            key={tab}
            initial={reduce ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: DURATION.fast, ease: EASE_OUT }}
            className="agent-scroll min-h-0 overscroll-contain px-4 pt-3 pb-5 sm:px-6"
          >
            <TabsContent value="prefs">
              <Preferences items={book.preferences} edit={setEdit} />
            </TabsContent>
            <TabsContent value="methods">
              <Methods items={book.methods} edit={setEdit} onPrompt={onPrompt} onClose={onClose} />
            </TabsContent>
            <TabsContent value="recent">
              <Reports items={book.recent} onPrompt={onPrompt} onClose={onClose} />
            </TabsContent>
          </motion.div>
        </Tabs>
      )}
    </div>
  );
}

function EditPage({
  edit,
  setEdit,
  book,
  disabled,
  saving,
  conflict,
  onResolve,
  onCancel,
  onSave,
  onRetry,
}: {
  edit: Edit;
  setEdit: (edit: Edit) => void;
  book?: GrowthBook;
  disabled: boolean;
  saving: boolean;
  conflict: boolean;
  onResolve: () => void;
  onCancel: () => void;
  onSave: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation("agent");
  const count = edit.action === "save" ? Array.from(edit.value.trim()).length : 0;
  const previous =
    edit.action === "forget_method"
      ? undefined
      : book?.preferences.find((p) => keyOf(p) === keyOf(edit));
  const invalid =
    edit.action === "save" &&
    (!count || count > 100 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(edit.value.trim()));
  return (
    <form
      className="agent-scroll border-chrome-border flex min-h-0 flex-col gap-4 border-t p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled && !invalid) onSave();
      }}
    >
      {edit.action === "save" ? (
        <>
          <fieldset disabled={disabled}>
            <legend className={subtle}>{t("growth.chooseTopic")}</legend>
            <div className="mt-1 flex flex-wrap gap-1">
              {topics.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  className={optionClass}
                  aria-pressed={topic === edit.topic}
                  onClick={() => setEdit({ ...edit, topic })}
                >
                  {t(`growth.topic.${topic}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset disabled={disabled}>
            <legend className={subtle}>{t("growth.scope")}</legend>
            <div className="mt-1 flex gap-1">
              {(["canvas", "personal"] as const).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  className={optionClass}
                  aria-pressed={scope === edit.scope}
                  onClick={() => setEdit({ ...edit, scope })}
                >
                  {t(`growth.${scope}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <Textarea
              autoFocus
              disabled={disabled}
              value={edit.value}
              aria-label={t("growth.prefs")}
              aria-invalid={invalid && count > 0}
              className="min-h-28 resize-none rounded-xl p-3 text-base leading-7"
              placeholder={t("growth.placeholder")}
              onChange={(e) => setEdit({ ...edit, value: e.target.value })}
            />
            <div
              className={cn(
                subtle,
                "mt-1 text-right tabular-nums",
                invalid && count > 0 && "text-destructive",
              )}
            >
              {count} / 100
            </div>
          </div>
          {previous && previous.value !== edit.value.trim() && (
            <p className="bg-chrome-hover rounded-lg p-3 text-[13px] leading-6 wrap-anywhere">
              <span className={cn(subtle, "block")}>
                {t(conflict ? "growth.currentValue" : "growth.replace")}
              </span>
              {previous.value}
            </p>
          )}
        </>
      ) : (
        <div className="space-y-2">
          <h3 className="font-medium leading-6 wrap-anywhere">
            {t("growth.forgetText", { name: edit.name })}
          </h3>
          <p className={subtle}>
            {edit.action === "forget"
              ? t(`growth.${edit.scope}`) + " · " + t("growth.forgetPref")
              : t("growth.forgetMethod")}
          </p>
        </div>
      )}
      {conflict && book && !previous && edit.action !== "forget_method" && (
        <p className={subtle}>{t("growth.gone")}</p>
      )}
      {conflict && (
        <div role="alert" className="text-status-warning text-[13px] leading-6">
          {t("growth.conflict")}
          {!book && !disabled && (
            <Button type="button" variant="ghost" onClick={onRetry}>
              {t("growth.retry")}
            </Button>
          )}
        </div>
      )}
      <div className={actions}>
        <Button disabled={saving} type="button" variant="ghost" onClick={onCancel}>
          {t("growth.cancel")}
        </Button>
        {conflict && book ? (
          <Button type="button" disabled={disabled} onClick={onResolve}>
            {t("growth.acknowledge")}
          </Button>
        ) : (
          <Button
            type="submit"
            variant={edit.action === "save" ? "default" : "destructive"}
            disabled={invalid || disabled || conflict || !book}
          >
            {t(
              saving ? "growth.saving" : edit.action === "save" ? "growth.save" : "growth.confirm",
            )}
          </Button>
        )}
      </div>
    </form>
  );
}

function Preferences({ items, edit }: { items: GrowthPreference[]; edit: (e: Edit) => void }) {
  const { t, i18n } = useTranslation("agent");
  const date = new Intl.DateTimeFormat(i18n.language, { month: "short", day: "numeric" });
  const unused = topics.find(
    (topic) => !items.some((p) => p.topic === topic && p.scope === "canvas"),
  );
  return (
    <>
      <div className={actions}>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            edit({ action: "save", scope: "canvas", topic: unused ?? "camera", value: "" })
          }
        >
          <Plus />
          {t("growth.add")}
        </Button>
      </div>
      {!items.length && <p className={cn(subtle, "py-6")}>{t("growth.emptyPrefs")}</p>}
      <div className="divide-chrome-border divide-y">
        {items.map((p) => {
          const overridden =
            p.scope === "personal" &&
            items.some((q) => q.scope === "canvas" && q.topic === p.topic);
          return (
            <article key={keyOf(p)} className="py-3.5">
              <div className="flex items-center gap-1">
                <span className="font-medium">{t(`growth.topic.${p.topic}`)}</span>
                <span className={cn(subtle, "ml-2 flex-1")}>{t(`growth.${p.scope}`)}</span>
                <button
                  type="button"
                  aria-label={t("growth.edit") + " " + p.value}
                  className={AGENT_ICON_BTN}
                  onClick={() =>
                    edit({ action: "save", value: p.value, topic: p.topic, scope: p.scope })
                  }
                >
                  <Pencil />
                </button>
                <button
                  type="button"
                  aria-label={t("growth.forget") + " " + p.value}
                  className={AGENT_ICON_BTN}
                  onClick={() =>
                    edit({ action: "forget", name: p.value, topic: p.topic, scope: p.scope })
                  }
                >
                  <Eraser />
                </button>
              </div>
              <p
                className={cn(
                  "my-1 text-[15px] leading-7 wrap-anywhere",
                  overridden && "text-muted-foreground",
                )}
              >
                {p.value}
              </p>
              <div className={cn(subtle, "flex flex-wrap gap-x-2 tabular-nums")}>
                {t(`growth.${p.source}`)} · {date.format(p.updatedAt)}
                {overridden && <span>{t("growth.shadowed")}</span>}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

function Methods({
  onClose,
  items,
  edit,
  onPrompt,
}: {
  items: GrowthMethod[];
  onClose: () => void;
  edit: (e: Edit) => void;
  onPrompt: (text: string) => void;
}) {
  const { t } = useTranslation("agent");
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState("all");
  const focus = useFocusNode();
  const needle = term.trim().toLocaleLowerCase();
  const found = items.filter((m) => {
    if (
      (filter === "active" && !m.active) ||
      (filter === "learning" && m.active) ||
      (filter === "exceptions" && !m.losses)
    )
      return false;
    const matches = (s: string) => s.toLocaleLowerCase().includes(needle);
    return (
      !needle ||
      matches(m.name) ||
      m.examples.some((e) => [e.title, e.when, e.observation, e.boundary].some(matches))
    );
  });
  if (!items.length)
    return (
      <div className="space-y-3 py-5">
        <p className={subtle}>{t("growth.emptyMethods")}</p>
        <Button variant="outline" onClick={() => onPrompt(t("reader.prompt.review"))}>
          {t("growth.review")}
        </Button>
      </div>
    );
  return (
    <>
      <div className="relative">
        <Search
          className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
          aria-hidden
        />
        <Input
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          className="h-10 rounded-xl pl-9"
          placeholder={t("growth.search")}
          aria-label={t("growth.search")}
        />
      </div>
      <div className="my-3 flex flex-wrap gap-1">
        {(["all", "active", "learning", "exceptions"] as const).map((k) => (
          <button
            type="button"
            key={k}
            className={optionClass}
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
          >
            {t(`growth.${k}`)}
          </button>
        ))}
      </div>
      <p className={cn(subtle, "mb-2")}>{t("growth.rule")}</p>
      {!found.length && (
        <p role="status" className="py-6 text-center">
          {t("growth.noMatch")}
        </p>
      )}
      {found.map((method) => (
        <details key={method.key} className="group/journal border-chrome-border border-t">
          <summary className="flex cursor-pointer list-none items-center gap-3 py-4 text-[15px] font-medium">
            <span className="min-w-0 flex-1 wrap-anywhere">
              {method.name}
              <span
                className={cn(
                  subtle,
                  "mt-1 flex flex-wrap items-center gap-1.5 font-normal tabular-nums",
                )}
              >
                {method.active && <Check className="text-status-success size-3.5" />}
                {t(method.active ? "growth.active" : "growth.learning")} ·{" "}
                {t("growth.used", { wins: method.wins, losses: method.losses, ties: method.ties })}
              </span>
            </span>
            <ChevronDown className="size-4 shrink-0 group-open/journal:rotate-180 motion-safe:transition-transform" />
          </summary>
          {method.scores.length > 0 && (
            <div className="bg-chrome-hover mb-3 space-y-1 rounded-xl p-3">
              <div className={subtle}>{t("growth.score")}</div>
              {method.scores.map((row) => (
                <div key={row.key} className="flex justify-between text-[13px] tabular-nums">
                  <span>{t(`reader.${row.key}`)}</span>
                  <span>
                    {row.win} / {row.loss} / {row.tie} / {row.abstain}
                  </span>
                </div>
              ))}
            </div>
          )}
          <h4 className={subtle}>{t("growth.evidence")}</h4>
          {method.examples.map((e, i) => (
            <div
              key={i}
              className="border-chrome-border my-3 space-y-1 border-l-2 pl-3 text-[13px] leading-6 wrap-anywhere"
            >
              <div className="flex flex-wrap items-center gap-2 font-medium">
                <span
                  className={cn(
                    e.result === "loss"
                      ? "text-status-warning"
                      : e.result === "win" && "text-status-success",
                  )}
                >
                  {t(`growth.${e.result}`)}
                </span>
                {e.nodeId ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-left hover:underline"
                    onClick={() => {
                      if (focus(e.nodeId!)) onClose();
                      else toast.info(t("growth.objectMissing"));
                    }}
                  >
                    <LocateFixed className="size-3.5" />
                    {e.title}
                  </button>
                ) : (
                  e.title
                )}
                {e.variable && <span className={subtle}>{e.variable}</span>}
              </div>
              <p>{e.observation}</p>
              <p className={subtle}>
                {t("growth.when")} · {e.when}
              </p>
              <p className={subtle}>
                {t("growth.limit")} · {e.boundary}
              </p>
            </div>
          ))}
          <div className={cn(actions, "mb-4")}>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                edit({ action: "forget_method", method: method.key, name: method.name })
              }
            >
              <Eraser />
              {t("growth.forget")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                onPrompt(
                  t("growth.applyPrompt", { name: method.name.replaceAll("@[", "@\u200b[") }),
                )
              }
            >
              {t("growth.apply")}
              <CornerDownLeft />
            </Button>
          </div>
        </details>
      ))}
    </>
  );
}

function Reports({
  items,
  onPrompt,
  onClose,
}: Pick<Props, "onPrompt" | "onClose"> & { items: GrowthReport[] }) {
  const { t } = useTranslation("agent");
  const focus = useFocusNode();
  const { getNode } = useReactFlow<CanvasNode>();
  const last = items[0];
  const inspect = last && !last.undone && !last.outputs && last.visualTargets > last.inspected;
  const retry =
    last && !last.undone && (last.failures + last.generationErrors > 0 || last.status === "failed");
  /** 只在点击时查询节点。画布可能已经被其他协作者编辑或删掉了该节点。 */
  const check = (output: GrowthOutput) => {
    const node = output.nodeId && getNode(output.nodeId);
    const kind = node && (node.data.kind === "character" ? "image" : node.data.kind);
    if (!node || kind !== output.kind || /[()\s]/.test(node.id)) {
      toast.info(t("growth.objectMissing"));
      return;
    }
    const reference = serializeChip({
      type: "node",
      id: node.id,
      name: node.data.label || output.label || t(`growth.output.${output.kind}`),
    });
    onPrompt(t("growth.output.prompt", { reference }));
  };
  const locate = (id: string) => {
    if (focus(id)) onClose();
    else toast.info(t("growth.objectMissing"));
  };
  return (
    <>
      <div className="flex flex-wrap gap-2 py-1">
        {inspect && (
          <Button variant="outline" size="sm" onClick={() => onPrompt(t("growth.checkPrompt"))}>
            {t("growth.check")}
          </Button>
        )}
        {retry && (
          <Button variant="outline" size="sm" onClick={() => onPrompt(t("growth.fixPrompt"))}>
            {t("growth.fix")}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => onPrompt(t("reader.prompt.review"))}>
          {t("growth.review")}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onPrompt(t("reader.prompt.compare"))}>
          {t("growth.compare")}
        </Button>
      </div>
      {!last && <p className={cn(subtle, "py-6")}>{t("growth.recentEmpty")}</p>}
      <ol className="divide-chrome-border divide-y">
        {items.map((r, i) => (
          <li key={`${i}-${r.endedAt}`} className="space-y-1.5 py-4 tabular-nums">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium">
                {i ? t("growth.earlier", { n: i }) : t("growth.latest")}
              </span>
              <span className={subtle}>
                {t(
                  r.undone
                    ? "growth.undone"
                    : r.status === "succeeded"
                      ? "growth.result"
                      : r.status === "failed"
                        ? "growth.runFailed"
                        : "growth.interrupted",
                )}
              </span>
              {r.endedAt && (
                <time className={subtle} dateTime={new Date(r.endedAt).toISOString()}>
                  {formatDate(r.endedAt, getCurrentLocale(), {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              )}
              {r.rating !== 0 && (
                <span className={cn(subtle, "ml-auto")}>
                  {t(r.rating === 1 ? "growth.liked" : "growth.disliked")}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
              {r.visualTargets > 0 && (
                <span>
                  {t("growth.inspected")}　{r.inspected} / {r.visualTargets}
                </span>
              )}
              {r.completed > 0 && (
                <span className={subtle}>{t("growth.tools", { count: r.completed })}</span>
              )}
              {r.failures + r.generationErrors > 0 && (
                <span className="text-status-warning">
                  {t("growth.errors", { count: r.failures + r.generationErrors })}
                </span>
              )}
            </div>
            {!!r.outputs?.length && (
              <details className="group/outputs" open={i === 0 && !r.undone}>
                <summary className="text-muted-foreground hover:text-foreground focus-visible:ring-node-ring flex min-h-9 cursor-pointer list-none items-center gap-1 rounded-lg text-[13px] outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
                  <ChevronDown className="size-4 -rotate-90 group-open/outputs:rotate-0 motion-safe:transition-transform" />
                  {t("growth.output.title", { count: r.outputs.length })}
                </summary>
                <ol>
                  {r.outputs.map((output, index) => (
                    <OutputRow
                      key={index}
                      output={output}
                      readonly={r.undone}
                      onLocate={locate}
                      onCheck={check}
                    />
                  ))}
                </ol>
              </details>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

/** 时间线上的圆点、文字和时间分别传达状态，键盘和触屏都能直接操作。 */
function OutputRow({
  output,
  readonly,
  onLocate,
  onCheck,
}: {
  output: GrowthOutput;
  readonly: boolean;
  onLocate: (id: string) => void;
  onCheck: (item: GrowthOutput) => void;
}) {
  const { t } = useTranslation("agent");
  const { state, nodeId } = output;
  const viewed = state === "viewed";
  const exceptional = state === "failed" || state === "expired" || state === "missing";
  const Icon = viewed ? CircleCheck : exceptional ? CircleAlert : Circle;
  const kind = t(`growth.output.${output.kind}`);
  const title = output.label || kind;
  const clock = (at: number) => formatDate(at, getCurrentLocale(), { timeStyle: "short" });
  return (
    <li className="relative flex flex-wrap items-center gap-x-2 gap-y-1 py-2 pl-7 text-[13px] before:absolute before:inset-y-0 before:left-2 before:w-px before:bg-chrome-border first:before:top-4 last:before:bottom-auto last:before:h-4">
      <Icon
        aria-hidden
        className={cn(
          "bg-panel absolute top-2.5 left-0 size-4 rounded-full",
          viewed
            ? "text-status-success"
            : exceptional
              ? "text-status-warning"
              : "text-muted-foreground",
        )}
      />
      <div className="min-w-0 flex-1 basis-36">
        <div className="leading-5 wrap-anywhere">{title}</div>
        <div className={cn(subtle, "flex flex-wrap items-baseline gap-x-2")}>
          {output.label && <span>{kind}</span>}
          <span>{clock(output.settledAt)}</span>
          <span>
            {t(`growth.output.${state}`)} {output.viewedAt && clock(output.viewedAt)}
          </span>
        </div>
      </div>
      {!readonly && nodeId && state !== "superseded" && (
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-9"
            aria-label={t("growth.output.locateNamed", { title })}
            onClick={() => onLocate(nodeId)}
          >
            <LocateFixed />
            {t("growth.output.locate")}
          </Button>
          {state === "pending" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9"
              aria-label={t("growth.output.checkNamed", { title })}
              onClick={() => onCheck(output)}
            >
              {t("growth.output.check")}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
