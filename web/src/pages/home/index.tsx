import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { useSearchParams, Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Clapperboard, Film, PanelsTopLeft, ShoppingBag, ArrowRight } from "lucide-react";
import type { ShowcaseDto } from "@/api/showcase/type";
import { InspirationGallery } from "@/components/home/inspiration-gallery";
import { useShowcase } from "@/hooks/use-showcase";
import { Composer } from "@/components/home/composer";
import { Segmented } from "@/components/home/segmented";
import { Studio } from "@/components/miiqo/studio";
import { PolicyLinks } from "@/components/miiqo/policy-links";
import { useComposerStore } from "@/store/composer";
import { takeCarry } from "@/utils/home/carry";

/** 访客的项目页签只有登录入口，登录后选中对应页签才需要最近项目和新建流程。 */
const CanvasTab = lazy(() =>
  import("@/components/home/canvas-tab").then(({ CanvasTab }) => ({ default: CanvasTab })),
);
const DramaTab = lazy(() =>
  import("@/components/home/drama-tab").then(({ DramaTab }) => ({ default: DramaTab })),
);
const MarketingTab = lazy(() =>
  import("@/components/home/marketing-tab").then(({ MarketingTab }) => ({ default: MarketingTab })),
);

const workspaces = [
  {
    value: "canvas",
    icon: PanelsTopLeft,
    content: CanvasTab,
    to: "/canvases",
    action: "canvasCard.newCanvas",
  },
  { value: "drama", icon: Film, content: DramaTab, to: "/drama", action: "dramaTab.new" },
  {
    value: "marketing",
    icon: ShoppingBag,
    content: MarketingTab,
    to: "/marketing",
    action: "marketingTab.new",
  },
] as const;
type CreateTab = "gen" | (typeof workspaces)[number]["value"];

/** 同一创作入口，登录后才挂载请求个人数据的最近项目。 */
export default function Home({
  onLogin,
  covered,
  showcase,
  guestShowcase,
}: {
  onLogin?: () => void;
  covered?: boolean;
  showcase?: ReactNode;
  guestShowcase?: ShowcaseDto | null;
} = {}) {
  const { t } = useTranslation("home");
  const [params, setParams] = useSearchParams();
  const active = workspaces.find((item) => item.value === params.get("create"));
  const memberShowcase = useShowcase(!onLogin && !active);
  const fill = useComposerStore((state) => state.fill);
  useEffect(() => {
    if (onLogin) return;
    const carried = takeCarry();
    if (carried) fill(carried);
  }, [fill, onLogin]);
  function switchTab(value: CreateTab) {
    const next = new URLSearchParams(params);
    if (value === "gen") next.delete("create");
    else next.set("create", value);
    setParams(next, { replace: true, preventScrollReset: true });
  }
  return (
    <Studio covered={covered}>
      <Segmented<CreateTab>
        className="mq-tabs"
        variant="pill"
        label={t("tabs.label")}
        value={active?.value ?? "gen"}
        onChange={switchTab}
        options={[
          {
            value: "gen",
            label: (
              <>
                <Clapperboard />
                {t("tabs.gen")}
              </>
            ),
          },
          ...workspaces.map((item) => ({
            value: item.value,
            label: (
              <>
                <item.icon />
                {t(`tabs.${item.value}`)}
              </>
            ),
          })),
        ]}
      />
      <div className="mq-workspace">
        {!active ? (
          <Composer target="new" guest={!!onLogin} covered={covered} />
        ) : onLogin ? (
          <div className="mq-projects">
            <button className="mq-create" type="button" onClick={onLogin}>
              <active.icon />
              {t(active.action)}
            </button>
            <Link to={active.to}>
              {t("miiqo.viewAll", { type: t(`tabs.${active.value}`) })}
              <ArrowRight />
            </Link>
          </div>
        ) : (
          <Suspense fallback={<div className="mq-projects" role="status" aria-busy="true" />}>
            <active.content />
          </Suspense>
        )}
      </div>
      {showcase}
      {/* 弹窗期间保留画廊的筛选、滚动位置和页面高度。 */}
      {!active && (
        <InspirationGallery showcase={onLogin ? (guestShowcase ?? null) : memberShowcase} />
      )}
      <PolicyLinks home />
    </Studio>
  );
}
