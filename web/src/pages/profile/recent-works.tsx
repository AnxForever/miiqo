import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowRight, ChevronRight, Film, RotateCcw, ShoppingBag, Workflow } from "lucide-react";

import type { CanvasListItemDto } from "@/api/canvas/type";
import type { DramaSummary } from "@/api/drama/type";
import type { ProjectSummary } from "@/api/marketing/type";
import { CanvasCover } from "@/components/home/canvas-cover";
import { ProjectPoster } from "@/components/home/project-poster";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDramaList } from "@/hooks/use-drama-list";
import { useMarketingList } from "@/hooks/use-marketing-list";
import { useRecentCanvases } from "@/hooks/use-recent-canvases";
import { dramaStatusLabel } from "@/utils/drama/options";
import { formatCanvasTime } from "@/utils/home/home";
import { mixWorks, type Work } from "@/utils/home/works";
import { projectStatusLine } from "@/utils/marketing/status";

type RecentWork = Work<CanvasListItemDto, DramaSummary, ProjectSummary>;
const LIMIT = 3;
const icons = { canvas: Workflow, drama: Film, marketing: ShoppingBag };

function RecentCard({ work }: { work: RecentWork }) {
  const { t } = useTranslation("profile");
  const { id, title, coverUrl, updatedAt } = work.item;
  const kind = t(`studioWorks.kind.${work.kind}`);
  const name = title.trim() || t("studioWorks.untitled");
  const Icon = icons[work.kind];
  const details = [formatCanvasTime(updatedAt)];
  if (work.kind === "drama") {
    const status = dramaStatusLabel(work.item.status, work.item.phase);
    if (work.item.episodeCount > 0)
      details.unshift(t("studioWorks.episodes", { count: work.item.episodeCount }));
    if (status) details.unshift(status.text);
  }
  if (work.kind === "marketing") details.unshift(projectStatusLine(work.item).text);
  const meta = details.filter(Boolean).join(" · ");
  return (
    <Link
      className="profile-work group/card"
      to={`/${work.kind}/${id}`}
      target={work.kind === "canvas" ? "_blank" : undefined}
      rel={work.kind === "canvas" ? "noopener" : undefined}
      data-work-kind={work.kind}
      aria-label={t("studioWorks.title", { kind, name }) + " · " + meta}
    >
      <div className="profile-work-frame">
        {work.kind === "canvas" ? (
          <CanvasCover id={id} coverUrl={coverUrl} />
        ) : (
          <ProjectPoster kind={work.kind} title={name} coverUrl={coverUrl} className="size-full" />
        )}
        <span className="profile-work-kind">
          <Icon size={14} aria-hidden />
          {kind}
        </span>
        <span className="profile-work-open" aria-hidden>
          {t("studioWorks.resume")}
          <ArrowRight size={16} />
        </span>
      </div>
      <div className="profile-work-caption">
        <h3 dir="auto" title={name}>
          {name}
        </h3>
        <p title={meta}>{meta}</p>
      </div>
    </Link>
  );
}

/** 三个列表均按更新时间倒序，分别取前三项即可决定总榜前三。失败的列表独立重试。 */
export function RecentWorks() {
  const { t } = useTranslation("profile");
  const canvases = useRecentCanvases(LIMIT);
  const dramas = useDramaList(LIMIT);
  const marketing = useMarketingList(LIMIT);
  const sources = [canvases, dramas, marketing];
  const failed = sources.filter((source) => source.failed);
  const loading = sources.some((source) => source.loading);
  const works = mixWorks(canvases.items, dramas.items, marketing.items).slice(0, LIMIT);
  const empty = !loading && !failed.length && !works.length;
  return (
    <section
      className="profile-recent"
      aria-labelledby="profile-recent-heading"
      aria-busy={loading}
    >
      <div className="profile-recent-heading">
        <h2 id="profile-recent-heading">{t("studioWorks.heading")}</h2>
        <Link to="/canvases?scope=all">
          {t("studioWorks.all")}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
      {empty ? (
        <div className="profile-first-work" data-slot="first-work">
          <div>
            <h3>{t("studioWorks.empty")}</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                nativeButton={false}
                render={<Link to="/" />}
                className="profile-studio rounded-full"
              >
                {t("studioWorks.create")}
                <ArrowRight />
              </Button>
              <Button
                nativeButton={false}
                variant="ghost"
                render={<Link to="/drama" />}
                className="rounded-full"
              >
                {t("studioWorks.script")}
              </Button>
            </div>
          </div>
          <div className="profile-first-stills" aria-hidden>
            {["ink_wash", "anime_90s", "animation_3d"].map((style) => (
              <img
                key={style}
                alt=""
                draggable={false}
                src={import.meta.env.BASE_URL + "drama-styles/" + style + ".webp"}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="profile-work-list">
          {works.map((work) => (
            <RecentCard key={work.kind + "-" + work.item.id} work={work} />
          ))}
          {loading &&
            !works.length &&
            Array.from({ length: LIMIT }, (_, i) => (
              <Skeleton key={i} className="profile-work-loading aspect-video rounded-2xl" />
            ))}
        </div>
      )}
      {failed.length > 0 && (
        <div className="profile-recent-error" role="status">
          {t(works.length ? "studioWorks.partial" : "studioWorks.failed")}
          <Button
            size="sm"
            variant="outline"
            onClick={() => failed.forEach((source) => source.reload())}
          >
            <RotateCcw />
            {t("retry")}
          </Button>
        </div>
      )}
    </section>
  );
}
