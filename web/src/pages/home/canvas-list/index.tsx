import { Link, useSearchParams } from "react-router";
import { Film, Plus, ShoppingBag, Workflow } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import type { CanvasListItemDto } from "@/api/canvas/type";
import type { DramaSummary } from "@/api/drama/type";
import type { ProjectSummary } from "@/api/marketing/type";
import { AssetSearch } from "@/components/assets/asset-search";
import { AssetsToolbar } from "@/components/assets/assets-toolbar";
import { TransferProgressDialog } from "@/components/canvas/transfer-progress-dialog";
import {
  CanvasCard,
  CanvasCardSkeleton,
  CardListNote,
  NewCanvasCard,
} from "@/components/home/canvas-card";
import { ImportCanvasButton } from "@/components/home/import-canvas-button";
import { ImportResultDialog } from "@/components/home/import-result-dialog";
import { Segmented } from "@/components/home/segmented";
import { Button } from "@/components/ui/button";
import { RECENT_CANVAS_LIMIT } from "@/constants/creation";
import { useCanvasImport } from "@/hooks/use-canvas-import";
import { useCanvasList } from "@/hooks/use-canvas-list";
import { useDramaList } from "@/hooks/use-drama-list";
import { useMarketingList } from "@/hooks/use-marketing-list";
import { DramaCard } from "@/pages/drama/drama-grid";
import { SharedDramaList } from "@/pages/drama/shared-list";
import { ProjectCard } from "@/pages/marketing/project-grid";
import { mixWorks, parseWorksScope, type WorksScope } from "@/utils/home/works";
import { PendingDeliveries } from "./pending-deliveries";
import "./works.css";

/** 画布还没有分页控件，先一次拉够 */
const PAGE_SIZE = 60;
/** 短剧每次加载的条数 */
const DRAMA_PAGE_SIZE = 24;
/** 营销片每次加载的条数 */
const MARKETING_PAGE_SIZE = 24;

/** 作品网格：和短剧工作室首页的短剧网格同一套列数和间距 */
const GRID = "mq-works-grid";
const icons = { canvas: Workflow, drama: Film, marketing: ShoppingBag };

/** 「＋ 新建短剧 / 营销片」卡：和画布的新建卡同一个样子，点了去对应工作室首页新建 */
function NewStudioCard({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      data-slot="new-studio-card"
      className="group/new text-muted-foreground hover:text-foreground focus-visible:ring-ring/60 relative block min-w-0 rounded-[18px] transition-colors duration-150 outline-none focus-visible:ring-3"
    >
      <span className="group-hover/new:bg-chrome-hover flex aspect-16/10 flex-col items-center justify-center gap-2.5 rounded-[18px] border border-dashed border-[color-mix(in_oklch,var(--foreground)_18%,transparent)] transition-colors duration-150">
        <span className="bg-chrome-hover ring-chrome-border grid size-12 place-items-center rounded-full ring-1">
          <Plus className="size-5" />
        </span>
        <span className="text-sm">{label}</span>
      </span>
    </Link>
  );
}

/**
 * 我的作品（原「所有画布」，设计稿 docs/design/首页 4.2）：大标题 + 半透明工具条（范围、导入画布、搜索）+ 作品网格。
 * 范围写在地址栏 ?scope=：全部（画布、短剧和营销片按更新时间混排）、个人画布（默认）、个人短剧、个人营销片；
 * 短剧 / 营销工作室首页的「更多」进来就是 ?scope=drama / ?scope=marketing。搜索同时作用于三类作品。
 */
export default function CanvasList() {
  const { t } = useTranslation("home");
  const [params, setParams] = useSearchParams();
  const scope = parseWorksScope(params.get("scope"));
  const list = useCanvasList(PAGE_SIZE);
  const dramas = useDramaList(DRAMA_PAGE_SIZE, list.keyword);
  const projects = useMarketingList(MARKETING_PAGE_SIZE, list.keyword);
  const canvasImport = useCanvasImport(list.reload);

  const setScope = (next: WorksScope) =>
    setParams(next === "mine" ? {} : { scope: next }, { replace: true });

  const canvasCard = (canvas: CanvasListItemDto, index: number) => (
    <CanvasCard
      key={`canvas-${canvas.id}`}
      canvas={canvas}
      variant="panel"
      shared={index < RECENT_CANVAS_LIMIT}
      deleting={list.deleting.has(canvas.id)}
      onTransferred={list.reload}
      onDelete={() => void list.remove(canvas.id)}
    />
  );
  const dramaCard = (drama: DramaSummary, index: number) => (
    <DramaCard
      key={`drama-${drama.id}`}
      drama={drama}
      index={index}
      instant
      deleting={dramas.deletingId === drama.id}
      onDelete={() => dramas.remove(drama.id)}
      onTransferred={dramas.reload}
    />
  );

  const projectCard = (project: ProjectSummary, index: number) => (
    <ProjectCard
      key={`marketing-${project.id}`}
      project={project}
      index={index}
      instant
      deleting={projects.deletingId === project.id}
      onDelete={() => projects.remove(project.id)}
    />
  );

  const showCanvases = scope === "all" || scope === "mine";
  const showDramas = scope === "all" || scope === "drama";
  const showProjects = scope === "all" || scope === "marketing";
  const loading =
    (showCanvases && list.loading) ||
    (showDramas && dramas.loading && dramas.items.length === 0) ||
    (showProjects && projects.loading && projects.items.length === 0);
  const failed =
    (showCanvases && list.error) ||
    (showDramas && dramas.failed) ||
    (showProjects && projects.failed);
  const retry = () => {
    if (showCanvases && list.error) list.reload();
    if (showDramas && dramas.failed) dramas.reload();
    if (showProjects && projects.failed) projects.reload();
  };
  const dramasMore = showDramas && !dramas.failed && dramas.hasMore;
  const projectsMore = showProjects && !projects.failed && projects.hasMore;
  const empty =
    (!showCanvases || list.items.length === 0) &&
    (!showDramas || dramas.items.length === 0) &&
    (!showProjects || projects.items.length === 0);

  const combined =
    scope === "all"
      ? mixWorks(
          list.error ? [] : list.items,
          dramas.failed ? [] : dramas.items,
          projects.failed ? [] : projects.items,
        )
      : [];
  let body;
  if (loading) {
    body = Array.from({ length: 6 }, (_, i) => <CanvasCardSkeleton key={i} variant="panel" />);
  } else if (failed && !combined.length) {
    body = (
      <CardListNote key="note" className="col-span-full">
        {t("works.failed")}
        <Button variant="outline" size="sm" onClick={retry}>
          {t("works.retry")}
        </Button>
      </CardListNote>
    );
  } else if (empty) {
    body = (
      <CardListNote key="note" className={scope === "all" ? "col-span-full" : undefined}>
        {list.keyword ? (
          <>
            {t("works.noResults", { query: list.keyword })}
            <Button variant="link" size="sm" onClick={() => list.setQuery("")}>
              {t("works.clearSearch")}
            </Button>
          </>
        ) : scope === "drama" ? (
          t("works.noDrama")
        ) : scope === "marketing" ? (
          t("works.noMarketing")
        ) : (
          t("works.noWork")
        )}
      </CardListNote>
    );
  } else if (scope === "mine") {
    body = list.items.map(canvasCard);
  } else if (scope === "drama") {
    body = dramas.items.map(dramaCard);
  } else if (scope === "marketing") {
    body = projects.items.map(projectCard);
  } else {
    body = combined.map((work, index) => {
      const Icon = icons[work.kind];
      return (
        <div className="mq-work-tile" data-kind={work.kind} key={work.kind + "-" + work.item.id}>
          {work.kind === "canvas"
            ? canvasCard(work.item, index)
            : work.kind === "drama"
              ? dramaCard(work.item, index)
              : projectCard(work.item, index)}
          <span className="mq-work-kind">
            <Icon size={13} aria-hidden />
            {t(`works.type.${work.kind}`)}
          </span>
        </div>
      );
    });
  }

  return (
    <div className="mq-works mx-auto w-full max-w-320 min-w-0 px-4 pb-24 md:px-10">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-6 md:pt-10">
        <h1 className="text-[28px] font-semibold tracking-[-0.025em] md:text-[34px]">
          {t("works.title")}
        </h1>
        {scope === "all" && (
          <DropdownMenu>
            <DropdownMenuTrigger className="mq-new-work" disabled={list.creating}>
              <Plus size={18} aria-hidden />
              {t(list.creating ? "canvasCard.creating" : "works.newProject")}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void list.create()}>
                <Workflow />
                {t("canvasCard.newCanvas")}
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link to="/drama" />}>
                <Film />
                {t("dramaTab.new")}
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link to="/marketing" />}>
                <ShoppingBag />
                {t("works.newAd")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <AssetsToolbar className="mt-6 mb-7">
        <Segmented<WorksScope>
          variant="chrome"
          label={t("works.scope")}
          className="max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          value={scope === "shared-drama" ? "shared-canvas" : scope}
          onChange={setScope}
          options={[
            { value: "all", label: t("works.all") },
            { value: "mine", label: t("works.mine") },
            { value: "drama", label: t("works.drama") },
            { value: "shared-canvas", label: t("works.shared") },
            { value: "marketing", label: t("works.marketing") },
          ]}
        />
        <div className="mq-work-search ml-auto flex items-center gap-1">
          {showCanvases && (
            <ImportCanvasButton importing={canvasImport.importing} onPick={canvasImport.pick} />
          )}
          <AssetSearch
            value={list.query}
            onChange={list.setQuery}
            placeholder={t("works.search")}
          />
        </div>
      </AssetsToolbar>

      {showCanvases && <PendingDeliveries onComplete={list.reload} />}

      {(scope === "shared-canvas" || scope === "shared-drama") && (
        <div className="mb-5">
          <Segmented<WorksScope>
            label={t("works.sharedType")}
            value={scope}
            onChange={setScope}
            options={[
              { value: "shared-canvas", label: t("works.type.canvas") },
              { value: "shared-drama", label: t("works.type.drama") },
            ]}
          />
        </div>
      )}
      {failed && combined.length > 0 && !loading && (
        <div className="text-muted-foreground mb-4 flex items-center gap-3 text-sm" role="status">
          {t("works.partial")}
          <Button variant="outline" size="sm" onClick={retry}>
            {t("works.retry")}
          </Button>
        </div>
      )}
      <div className={GRID} aria-busy={loading}>
        {scope === "shared-drama" || scope === "shared-canvas" ? (
          <SharedDramaList
            canvas={scope === "shared-canvas"}
            key={scope + list.keyword}
            clearSearch={() => list.setQuery("")}
            keyword={list.keyword}
          />
        ) : scope === "all" ? null : scope === "drama" ? (
          <NewStudioCard to="/drama" label={t("dramaTab.new")} />
        ) : scope === "marketing" ? (
          <NewStudioCard to="/marketing" label={t("works.newAd")} />
        ) : (
          <NewCanvasCard
            variant="panel"
            creating={list.creating}
            onCreate={() => void list.create()}
          />
        )}
        {/* 切换范围时直接换内容，不做列表的进出场动画 */}
        {scope !== "shared-drama" && scope !== "shared-canvas" && body}
      </div>

      {(dramasMore || projectsMore) && !loading && (
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {dramasMore && (
            <Button
              variant="outline"
              className="rounded-full"
              disabled={dramas.loading}
              onClick={dramas.loadMore}
            >
              {t(
                dramas.loading
                  ? "works.loading"
                  : dramas.moreFailed
                    ? "works.retryDrama"
                    : "works.moreDrama",
              )}
            </Button>
          )}
          {projectsMore && (
            <Button
              variant="outline"
              className="rounded-full"
              disabled={projects.loading}
              onClick={projects.loadMore}
            >
              {t(
                projects.loading
                  ? "works.loading"
                  : projects.moreFailed
                    ? "works.retryAd"
                    : "works.moreMarketing",
              )}
            </Button>
          )}
        </div>
      )}

      <ImportResultDialog
        report={canvasImport.pending?.report ?? null}
        onClose={canvasImport.closeReport}
        onOpen={canvasImport.openImported}
      />
      {/* 导入期间把用户锁在进度弹窗里，不能点列表、不能再选文件 */}
      <TransferProgressDialog
        open={canvasImport.importing}
        kind="import"
        cancelling={canvasImport.cancelling}
        onCancel={canvasImport.cancel}
      />
    </div>
  );
}
