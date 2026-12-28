import { useTranslation } from "react-i18next";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Check,
  ChevronDown,
  Minus,
  PanelRight,
  PencilLine,
  PictureInPicture2,
  Settings,
  SquarePen,
  Trash2,
} from "lucide-react";

import type { AgentSessionDto } from "@/api/agent/type";
import { MOD } from "@/components/canvas-editor/keys";
import { AgentMark } from "@/components/brand/agent-mark";
import { ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import type { AgentController } from "@/hooks/use-agent-controller";
import { cn } from "@/lib/utils";
import { useAgentSettings } from "@/store/agent-settings";

import { AGENT_ICON_BTN as ICON_BTN, AGENT_POP } from "./styles";
import { GrowthBookDialog } from "./growth-book";
import { CreativeMenu, Greeting, ReadingMenu } from "./reader-tools";

/**
 * 会话标题即历史入口（设计稿 6.12，原为单独的「历史会话」图标）：
 * 单击向下弹出历史会话；双击原地改名，Enter 或失焦提交，Esc 取消。
 * 历史里当前会话打勾；运行中不能切换到别的会话；删除要点两次。
 */
function TitleHistory({
  ctl,
  title,
  searchable,
}: {
  ctl: AgentController;
  title: string;
  searchable: boolean;
}) {
  const { t } = useTranslation("agent");
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase();
  const matches = term
    ? ctl.sessions.filter((s) => (s.title || t("panel.newChat")).toLocaleLowerCase().includes(term))
    : ctl.sessions;
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const editingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const locked = ctl.busy || ctl.sending || ctl.opening || pending;
  useLayoutEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus();
    }
  }, [editing]);
  const begin = () => {
    if (!ctl.session || pending) return;
    setOpen(false);
    setConfirming(null);
    setDraft(title);
    editingRef.current = true;
    setEditing(true);
  };
  const finish = (save: boolean, keyboard: boolean) => {
    if (!editingRef.current) return;
    editingRef.current = false;
    restoreFocus.current = keyboard;
    setEditing(false);
    const next = draft.trim();
    if (save && next && next !== title) {
      setPending(true);
      void ctl.rename(next).finally(() => setPending(false));
    }
  };
  if (editing) {
    return (
      <Input
        ref={input}
        value={draft}
        maxLength={40}
        aria-label={t("panel.title")}
        className="h-7 min-w-0 flex-1 text-sm"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish(true, false)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          event.stopPropagation();
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          finish(event.key === "Enter", true);
        }}
      />
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        setQuery("");
        setConfirming(null);
      }}
    >
      <ChromeTooltip label={t("panel.history")} side="bottom">
        <PopoverTrigger
          ref={trigger}
          aria-label={t("panel.current", { title })}
          onDoubleClick={begin}
          className="hover:bg-chrome-hover data-popup-open:bg-chrome-hover focus-visible:ring-node-ring/60 -ml-1.5 flex h-8 max-w-full min-w-0 items-center gap-1 rounded-lg px-1.5 outline-none transition-colors duration-120 focus-visible:ring-2"
        >
          <span className="min-w-0 truncate text-sm font-semibold tracking-[-0.01em]">{title}</span>
          <ChevronDown className="text-muted-foreground size-3.5 shrink-0" />
        </PopoverTrigger>
      </ChromeTooltip>
      <PopoverContent
        side="bottom"
        align="start"
        className={cn(
          AGENT_POP,
          "max-h-[min(62dvh,var(--available-height))] w-[min(316px,calc(100vw-24px))] gap-1 overflow-hidden p-1.5 motion-reduce:animate-none",
        )}
      >
        <div className="border-chrome-border flex shrink-0 items-center justify-between gap-2 border-b px-2.5 pt-1 pb-2">
          <PopoverTitle className="text-sm font-semibold">{t("panel.history")}</PopoverTitle>
          {ctl.session && (
            <button
              type="button"
              aria-label={t("panel.rename")}
              disabled={pending}
              onClick={begin}
              className="text-muted-foreground hover:bg-chrome-hover hover:text-foreground focus-visible:ring-node-ring/60 flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-xs outline-none focus-visible:ring-2 disabled:opacity-40"
            >
              <PencilLine className="size-3.5" aria-hidden />
              {t("panel.rename")}
            </button>
          )}
        </div>
        {searchable && (ctl.sessions.length > 5 || query !== "") && (
          <Input
            type="search"
            className="my-1 h-9 rounded-xl"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setConfirming(null);
            }}
            placeholder={t("reader.search")}
            aria-label={t("reader.search")}
          />
        )}
        <div className="agent-scroll min-h-0 overscroll-contain">
          {matches.length === 0 && (
            <p className="text-muted-foreground px-2.5 py-3 text-center text-xs">
              {t(term ? "reader.noResults" : "panel.empty")}
            </p>
          )}
          {matches.map((s: AgentSessionDto) => {
            const current = s.id === ctl.session?.id;
            const label = s.title || t("panel.newChat");
            return (
              <div
                key={s.id}
                className={cn("flex items-center gap-1 rounded-lg", current && "bg-chrome-hover")}
              >
                <button
                  type="button"
                  disabled={locked && !current}
                  aria-current={current ? "true" : undefined}
                  title={locked && !current ? t("panel.locked") : label}
                  onClick={() => {
                    setOpen(false);
                    setConfirming(null);
                    if (!current) ctl.openSession(s);
                  }}
                  className="hover:bg-chrome-hover focus-visible:ring-node-ring/60 flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] outline-none focus-visible:ring-2 disabled:opacity-40"
                >
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  {current && <Check className="size-4 shrink-0" />}
                </button>
                <button
                  type="button"
                  aria-label={t(confirming === s.id ? "panel.confirmRemove" : "panel.remove", {
                    title: label,
                  })}
                  disabled={locked}
                  onClick={(event) => {
                    if (event.detail > 1) return;
                    if (confirming !== s.id) return setConfirming(s.id);
                    setConfirming(null);
                    setPending(true);
                    void ctl.remove(s).finally(() => setPending(false));
                  }}
                  className={cn(
                    "text-muted-foreground hover:text-destructive focus-visible:ring-node-ring/60 flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs outline-none focus-visible:ring-2 disabled:opacity-30",
                    confirming === s.id && "text-destructive",
                  )}
                >
                  <Trash2 className="size-3.5" />
                  {confirming === s.id && t("panel.confirm")}
                </button>
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** 设置：显示思考过程、生成前确认（固定开）。Agent 模型和上下文用量在输入框右下角 */
function SettingsPopover() {
  const { t } = useTranslation("agent");
  const id = useId();
  const settings = useAgentSettings();
  return (
    <Popover>
      <ChromeTooltip label={t("panel.settings")} side="bottom">
        <PopoverTrigger aria-label={t("panel.settings")} className={ICON_BTN}>
          <Settings />
        </PopoverTrigger>
      </ChromeTooltip>
      <PopoverContent
        side="bottom"
        align="end"
        className={cn(
          AGENT_POP,
          "w-[min(260px,calc(100vw-24px))] max-h-(--available-height) gap-3 overflow-y-auto p-3 motion-reduce:animate-none",
        )}
      >
        <section className="flex items-center justify-between gap-3">
          <label htmlFor={id} className="text-[13px]">
            {t("panel.thinking")}
          </label>
          <Switch
            id={id}
            size="sm"
            checked={settings.showThinking}
            onCheckedChange={(v) => settings.patch({ showThinking: v })}
          />
        </section>
        <section className="flex items-center justify-between gap-3">
          <span className="text-[13px]">{t("panel.approval")}</span>
          <span className="text-muted-foreground shrink-0 text-xs">{t("panel.always")}</span>
        </section>
        <p className="text-muted-foreground text-xs leading-relaxed">{t("panel.usage")}</p>
      </PopoverContent>
    </Popover>
  );
}

/**
 * 顶栏：品牌标识 + 标题（即历史入口）+ 新对话 / 停靠 / 设置 / 收起。
 * 浮窗时拖顶栏移动（按在按钮或输入框上不触发拖动）；消息流滚离顶部后，下方出现一条两端渐隐的分隔线。
 */
export function AgentHeader({
  ctl,
  title,
  docked,
  canDock,
  scrolled,
  onToggleDock,
  onPrompt,
  onClose,
  closeShortcut = `${MOD}/`,
  onDragStart,
}: {
  ctl: AgentController;
  title: string;
  /** 现在是否停靠在右侧 */
  docked: boolean;
  /** 能不能停靠：null 不显示按钮（窄屏）；false 是窗口太窄，按钮变淡并说明原因 */
  canDock: boolean | null;
  /** 消息流已滚离顶部 */
  scrolled: boolean;
  onToggleDock: () => void;
  /** 仅普通创作面板提供阅读和导演快捷操作。 */
  onPrompt?: (text: string) => void;
  /** 收起；嵌在页面里的助手（短剧工作台右栏）没有「收起」，不传 */
  onClose?: () => void;
  /** 「收起」提示里的快捷键，缺省是画布的 ⌘/ */
  closeShortcut?: string;
  /** 在顶栏空白处按下：开始拖动；停靠和窄屏不传 */
  onDragStart?: (e: ReactPointerEvent) => void;
}) {
  const { t } = useTranslation(["agent", "common"]);
  const [journal, setJournal] = useState(false);
  const dockLabel = t(docked ? "panel.float" : canDock ? "panel.dock" : "panel.tooNarrow");
  const blocked = ctl.busy || ctl.sending || ctl.opening;
  return (
    <header
      className={cn(
        "relative flex h-[52px] shrink-0 items-center gap-0.5 pr-3 pl-3.5",
        onPrompt && "h-14",
        onDragStart && "cursor-grab active:cursor-grabbing",
      )}
      onPointerDown={(e) => {
        if (onDragStart && !(e.target as HTMLElement).closest("button, input")) onDragStart(e);
      }}
    >
      {onPrompt ? <Greeting /> : <AgentMark size={28} className="mr-1.5" />}
      <div className="flex min-w-0 flex-1">
        <TitleHistory key={ctl.session?.id} ctl={ctl} title={title} searchable={!!onPrompt} />
      </div>
      <ChromeTooltip
        label={t(ctl.opening ? "panel.loadingList" : blocked ? "panel.busy" : "panel.newChat")}
        side="bottom"
      >
        <button
          type="button"
          aria-label={t("panel.newChat")}
          disabled={blocked}
          onClick={ctl.newSession}
          className={ICON_BTN}
        >
          <SquarePen />
        </button>
      </ChromeTooltip>
      {onPrompt && (
        <>
          <ReadingMenu />
          <CreativeMenu
            onJournal={ctl.canvasId ? () => setJournal(true) : undefined}
            pendingId={ctl.pending?.id}
            approvals={ctl.state.approvals}
            onPrompt={onPrompt}
            disabled={ctl.opening || ctl.openFailed}
          />
          {ctl.canvasId && (
            <GrowthBookDialog
              key={ctl.canvasId}
              open={journal}
              canvasId={ctl.canvasId}
              onClose={() => setJournal(false)}
              onPrompt={onPrompt}
            />
          )}
        </>
      )}
      {canDock !== null && (
        <ChromeTooltip label={dockLabel} side="bottom">
          <button
            type="button"
            aria-label={dockLabel}
            aria-pressed={docked}
            // 不用 disabled：禁用的按钮不触发 Tooltip，用户就看不到为什么不能点
            aria-disabled={!docked && !canDock}
            onClick={() => (docked || canDock) && onToggleDock()}
            className={cn(ICON_BTN, !docked && !canDock && "opacity-40")}
          >
            {docked ? <PictureInPicture2 /> : <PanelRight />}
          </button>
        </ChromeTooltip>
      )}
      <SettingsPopover />
      {onClose && (
        <ChromeTooltip label={t("common:brand.closeAgent")} shortcut={closeShortcut} side="bottom">
          <button
            type="button"
            aria-label={t("common:brand.closeAgent")}
            onClick={onClose}
            className={ICON_BTN}
          >
            <Minus />
          </button>
        </ChromeTooltip>
      )}
      <span
        aria-hidden
        className={cn(
          "via-chrome-border absolute inset-x-4 bottom-0 h-px bg-linear-to-r from-transparent to-transparent transition-opacity duration-120",
          scrolled ? "opacity-100" : "opacity-0",
        )}
      />
    </header>
  );
}
