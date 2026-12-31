import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import {
  CodeXml,
  FileText,
  GalleryVerticalEnd,
  PanelTopClose,
  PanelTopOpen,
  X,
} from "lucide-react";
import { moveChoice } from "@/lib/choice-keys";
import { cn } from "@/lib/utils";
import { ProjectLoadError } from "@/components/home/project-load-error";

import { MotionConfig } from "motion/react";
import { useDefaultLayout } from "react-resizable-panels";

import type { Project } from "@/api/marketing/type";
import { Logo } from "@/components/brand/logo";
import { FocusLoader } from "@/components/focus-loader";
import { MarketingComposer } from "@/components/marketing/marketing-composer";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { useMediaQuery } from "@/hooks/use-media-query";
import "./workbench.css";
import { useDocumentThemeClass } from "@/hooks/use-document-theme";
import { usePageTitle } from "@/hooks/use-page-title";
import { useMarketingProject } from "@/hooks/use-marketing-project";
import { useCreditsStore } from "@/store/credits";
import { useWorkbenchStore } from "@/store/marketing-workbench";
import { formatPageTitle } from "@/utils/page-title";
import {
  defaultSelection,
  nextSelection,
  resolveSelection,
  shotIndexAt,
} from "@/utils/marketing/workbench";

import { AssetList } from "./asset-list";
import { FactDialog } from "./facts";
import { useWorkbenchTarget } from "./hooks";
import { InspectorPlaceholder, ReverseInspector, ScriptInspector } from "./inspector";
import { Stage } from "./stage";
import { TopBar } from "./top-bar";
import { useMarketingActions } from "./use-actions";

/** 加载层开始退场时不用做什么：创作台自己的入场随挂载播放 */
const noop = () => {};

const ROOT_CLASS =
  "home-theme bg-background text-foreground flex h-svh w-full flex-col gap-2.5 overflow-hidden p-2.5 max-lg:h-dvh max-lg:gap-2 max-lg:p-1.5";

/** 正在输入或开着弹窗时，快捷键不响应 */
function shortcutsBlocked(event: KeyboardEvent): boolean {
  const target = event.target;
  if (
    target instanceof Element &&
    target.closest(
      "input,textarea,select,button,a,summary,[contenteditable]:not([contenteditable=false]),[role=button],[role=slider],[role=menuitem],[role=option],[role=separator]",
    )
  )
    return true;
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  return !!document.querySelector(
    "[role=dialog],[role=alertdialog],[role=menu],[role=combobox][aria-expanded=true]",
  );
}

/** 分栏拖拽条：平时透明，悬停或拖动时中间出现一条细线 */
const HANDLE =
  "w-2.5 bg-transparent before:absolute before:inset-y-8 before:left-1/2 before:w-0.5 before:-translate-x-1/2 before:rounded-full before:transition-colors before:duration-150 hover:before:bg-beam/60 data-[separator=active]:before:bg-beam";

/** 分栏里的一格：子元素撑满高度 */
const CELL = "flex h-full min-h-0 min-w-0 flex-col *:min-h-0 *:flex-1";

type WorkbenchPanes = {
  list: (onPick?: () => void) => React.ReactNode;
  stage: React.ReactNode;
  inspector: React.ReactNode;
  hasScript: boolean;
};

/** 素材、脚本和提示词在播放器下方切换，打开列表不会销毁播放器或正在编辑的文稿。 */
function CompactColumns({ list, stage, inspector, hasScript }: WorkbenchPanes) {
  const { t } = useTranslation("home");
  const [browsing, setBrowsing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const tab = useWorkbenchStore((state) => state.tab);
  const selection = useWorkbenchStore((state) => state.selection);
  const reference = selection === "ref";
  const active = browsing ? "assets" : hasScript ? tab : "script";
  const items = [
    { value: "assets", label: t("marketingPage.assetsAndVideos"), icon: GalleryVerticalEnd },
    {
      value: "script",
      label: reference ? t("marketingPage.referenceBreakdown") : t("marketingPage.script"),
      icon: FileText,
    },
    ...(hasScript ? [{ value: "prompt", label: t("marketingPage.prompt"), icon: CodeXml }] : []),
  ] as const;
  const showSelection = () => {
    setBrowsing(false);
    setCollapsed(false);
  };
  return (
    <div className="mq-compact flex min-h-0 flex-1 flex-col gap-1.5" data-collapsed={collapsed}>
      <div id="marketing-preview" className="mq-compact-preview" hidden={collapsed}>
        {stage}
      </div>
      <div className="flex min-w-0 items-center gap-1">
        <div
          className="bg-chrome ring-chrome-border flex min-w-0 flex-1 rounded-full p-0.5 ring-1"
          role="tablist"
          aria-label={t("marketingPage.workbenchPanels")}
          onKeyDown={moveChoice}
        >
          {items.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`marketing-tab-${value}`}
              aria-selected={active === value}
              tabIndex={active === value ? 0 : -1}
              aria-controls={value === "assets" ? "marketing-assets" : "marketing-copy"}
              className={cn(
                "inline-flex min-h-8 min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-beam",
                active === value
                  ? "bg-beam/15 text-foreground"
                  : "text-muted-foreground hover:bg-chrome-hover",
              )}
              onClick={() => {
                setBrowsing(value === "assets");
                if (value === "script" || value === "prompt")
                  useWorkbenchStore.getState().setTab(value);
              }}
            >
              <Icon className="size-3.5 shrink-0 max-[365px]:hidden" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-controls="marketing-preview"
          aria-expanded={!collapsed}
          aria-label={
            collapsed ? t("marketingPage.expandPreview") : t("marketingPage.collapsePreview")
          }
          onClick={() => {
            if (!collapsed) useWorkbenchStore.getState().controls?.pause();
            setCollapsed(!collapsed);
          }}
        >
          {collapsed ? <PanelTopOpen /> : <PanelTopClose />}
        </Button>
      </div>
      <div
        id="marketing-assets"
        role="tabpanel"
        aria-labelledby="marketing-tab-assets"
        hidden={!browsing}
        className="min-h-0 flex-1 *:h-full"
      >
        {list(showSelection)}
      </div>
      <div
        id="marketing-copy"
        role="tabpanel"
        aria-labelledby={`marketing-tab-${hasScript ? tab : "script"}`}
        hidden={browsing}
        className="min-h-0 flex-1 *:h-full"
        onClickCapture={(event) => {
          const target = event.target as HTMLElement;
          if (
            target.closest("[data-shot]") &&
            !target.closest("input, textarea, select, [role=combobox], a")
          )
            setCollapsed(false);
        }}
      >
        {inspector}
      </div>
    </div>
  );
}

/** 宽屏可拖动调整左右栏的宽度，拖好的尺寸记在本机。 */
function Columns(props: WorkbenchPanes) {
  const { list, stage, inspector } = props;
  const wide = useMediaQuery("(min-width: 1024px)");
  const layout = useDefaultLayout({
    id: "marketing-workbench-columns",
    panelIds: ["list", "stage", "inspector"],
  });
  if (!wide) return <CompactColumns {...props} />;
  return (
    <ResizablePanelGroup
      orientation="horizontal"
      className="min-h-0 flex-1"
      defaultLayout={layout.defaultLayout}
      onLayoutChanged={layout.onLayoutChanged}
    >
      <ResizablePanel id="list" defaultSize={248} minSize={200} maxSize="35%">
        <div className={CELL}>{list()}</div>
      </ResizablePanel>
      <ResizableHandle className={HANDLE} />
      <ResizablePanel id="stage" minSize={360}>
        <div className={CELL}>{stage}</div>
      </ResizablePanel>
      <ResizableHandle className={HANDLE} />
      <ResizablePanel id="inspector" defaultSize={400} minSize={300} maxSize="45%">
        <div className={CELL}>{inspector}</div>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

/**
 * 创作台：轮次与选中项的初始化、跟随（新开一轮自动切过去、脚本被替换时回落）、快捷键与三栏布局。
 */
function Workbench({ project }: { project: Project }) {
  const { t } = useTranslation("home");
  const actions = useMarketingActions(project);
  const available = useCreditsStore((state) => state.credits?.available ?? null);
  const { round, selection, script } = useWorkbenchTarget(project.id);
  const [composerOpen, setComposerOpen] = useState(false);
  const [factsOpen, setFactsOpen] = useState(false);
  // 每次打开换一个 key，表单重新取最新的商品信息；关闭时不卸载，留给退出动画
  const [factsSession, setFactsSession] = useState(0);
  const openFacts = () => {
    setFactsSession((n) => n + 1);
    setFactsOpen(true);
  };
  const latestRound = project.rounds[0];
  const seenLatest = useRef(latestRound?.id);

  // 进页面 / 轮次被删：选最新一轮；新开了一轮（再写一轮发送成功）：切过去并收起生成框
  useEffect(() => {
    const store = useWorkbenchStore.getState();
    const known = project.rounds.find((item) => item.id === store.roundId);
    if (latestRound && latestRound.id !== seenLatest.current) {
      seenLatest.current = latestRound.id;
      store.setRound(latestRound.id, defaultSelection(latestRound));
      setComposerOpen(false);
      return;
    }
    if (!known && latestRound) store.setRound(latestRound.id, defaultSelection(latestRound));
  }, [project.rounds, latestRound]);

  // 当前选中不在这一轮了（脚本被替换、写脚本结束）：按默认规则回落
  useEffect(() => {
    if (!round) return;
    const next = resolveSelection(round, selection);
    if (next !== selection) useWorkbenchStore.getState().select(next);
  }, [round, selection]);

  // 快捷键：空格播放 / 暂停，← → 上一镜 / 下一镜，↑ ↓ 切换左栏，F 全屏，Esc 收起生成框
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      if (
        event.key === "Escape" &&
        composerOpen &&
        !document.querySelector(
          "[role=dialog],[role=alertdialog],[role=menu],[role=combobox][aria-expanded=true]",
        )
      ) {
        setComposerOpen(false);
        return;
      }
      if (shortcutsBlocked(event) || composerOpen || !round) return;
      const store = useWorkbenchStore.getState();
      const { controls } = store;
      switch (event.key) {
        case " ":
          if (!controls) return;
          event.preventDefault();
          controls.toggle();
          return;
        case "ArrowLeft":
        case "ArrowRight": {
          const shots =
            store.selection === "ref" ? (round.reverse?.shots ?? []) : (script?.shots ?? []);
          if (!controls || shots.length === 0) return;
          event.preventDefault();
          const index = Math.max(0, shotIndexAt(shots, store.time));
          const next = Math.min(
            Math.max(index + (event.key === "ArrowRight" ? 1 : -1), 0),
            shots.length - 1,
          );
          controls.seek(shots[next].start, store.playing);
          return;
        }
        case "ArrowUp":
        case "ArrowDown": {
          const next = nextSelection(round, store.selection, event.key === "ArrowDown" ? 1 : -1);
          if (!next || next === store.selection) return;
          event.preventDefault();
          store.select(next);
          return;
        }
        case "f":
        case "F":
          controls?.fullscreen();
          return;
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [round, script, composerOpen]);

  let inspector: React.ReactNode;
  if (!round || (round.status !== "ready" && !(selection === "ref" && round.refVideo))) {
    inspector = <InspectorPlaceholder loading={round?.status === "scripting"} />;
  } else if (selection === "ref") {
    inspector = (
      <ReverseInspector project={project} round={round} available={available} actions={actions} />
    );
  } else if (script) {
    inspector = (
      <ScriptInspector
        key={script.id}
        project={project}
        round={round}
        script={script}
        available={available}
        actions={actions}
      />
    );
  } else {
    inspector = <InspectorPlaceholder loading={false} />;
  }

  return (
    <div data-slot="marketing-workbench" className={ROOT_CLASS}>
      <TopBar
        project={project}
        round={round}
        available={available}
        actions={actions}
        composerOpen={composerOpen}
        onRound={(id) => {
          const next = project.rounds.find((item) => item.id === id);
          if (next && id !== round?.id)
            useWorkbenchStore.getState().setRound(id, defaultSelection(next));
        }}
        onEditFacts={openFacts}
        onComposer={() => setComposerOpen((open) => !open)}
      />
      <Columns
        hasScript={!!script && round?.status === "ready"}
        list={(onPick) => (
          <AssetList
            project={project}
            round={round}
            actions={actions}
            onEditFacts={openFacts}
            onPick={onPick}
          />
        )}
        stage={<Stage project={project} available={available} actions={actions} />}
        inspector={inspector}
      />

      {composerOpen && (
        <div
          data-slot="marketing-composer-panel"
          className="bg-chrome ring-chrome-border fixed top-17 right-3 z-40 max-h-[calc(100dvh-84px)] w-[min(760px,calc(100vw-24px))] overflow-y-auto rounded-[28px] p-2 shadow-2xl ring-1 backdrop-blur-xl"
        >
          <div className="flex justify-end px-1 pb-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("marketingPage.collapse")}
              title={t("marketingPage.collapseEsc")}
              onClick={() => setComposerOpen(false)}
            >
              <X />
            </Button>
          </div>
          <MarketingComposer project={project} />
        </div>
      )}

      {project.product && (
        <FactDialog
          key={factsSession}
          facts={project.product}
          productAssets={project.productAssets}
          modelAsset={round ? round.modelAsset : null}
          imagesLocked={project.rounds.some((item) => item.status === "scripting")}
          open={factsOpen}
          busy={!!actions.busy.facts || !!actions.busy["refresh-facts"]}
          onOpenChange={setFactsOpen}
          onSave={(next) =>
            void actions.saveFacts({ ...next, round }).then((ok) => ok && setFactsOpen(false))
          }
          onRefresh={(next) =>
            void (async () => {
              if (!(await actions.saveFacts({ ...next, round }))) return;
              if (await actions.refreshFacts()) setFactsOpen(false);
            })()
          }
        />
      )}
    </div>
  );
}

/**
 * 营销片详情页（/marketing/:id，全屏创作台，设计 docs/design/营销工作室/创作台.md）：
 * 顶栏切轮次，左栏选原片 / 脚本并看商品信息，中间舞台播放当前成片或参考镜头，右栏检查器看拆解 / 脚本 / 提示词。
 * 数据读本地缓存，进页面拉一次，之后靠 WebSocket 推送；断线重连后重新拉详情对账。
 */
export default function MarketingDetailPage() {
  useDocumentThemeClass("home-theme");
  const { t } = useTranslation("home");
  const { id } = useParams();
  const { project, status, reload } = useMarketingProject(id);
  usePageTitle(formatPageTitle(project?.title, t("marketingPage.studioName")));

  // 离开页面或换项目时清空视图状态（选中项、模式、时间）。只在清理阶段做：
  // 父组件的 effect 晚于子组件执行，进页面时清空会冲掉创作台刚选好的轮次
  useEffect(() => () => useWorkbenchStore.getState().reset(), [id]);
  /** 进场加载层已收起 */
  const [revealed, setRevealed] = useState(false);
  const onLoaderDone = useCallback(() => setRevealed(true), []);

  if (status === "error" && !project)
    return (
      <ProjectLoadError
        title={t("marketingPage.detailLoadFailed")}
        back={{ to: "/marketing", label: t("marketingPage.backToStudio") }}
        retry={{ label: t("marketingPage.retry"), run: reload }}
      />
    );
  // 进场加载层（和进画布、短剧工作台同一套）：数据到了且 Logo 聚焦完才退场。
  // 固定放在创作台后面：数据到达时它的位置不变，否则会被卸载重挂，动画从头再播
  const loader = !revealed && (
    <FocusLoader
      icon={<Logo size={56} animated />}
      plainIcon
      title={t("common:brand.name")}
      subtitle={
        project
          ? t("marketingPage.openingTitle", { title: project.title })
          : t("marketingPage.opening")
      }
      label={
        project
          ? t("marketingPage.openingLabel", { title: project.title })
          : t("marketingPage.opening")
      }
      ready={!!project}
      onOpen={noop}
      onDone={onLoaderDone}
    />
  );

  return (
    <MotionConfig reducedMotion="user">
      {project ? <Workbench key={project.id} project={project} /> : null}
      {loader}
    </MotionConfig>
  );
}
