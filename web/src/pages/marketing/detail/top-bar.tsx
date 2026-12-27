import { useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { moveChoice } from "@/lib/choice-keys";
import { Logo } from "@/components/brand/logo";
import { Popover, PopoverTrigger, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleDashed,
  CircleX,
  Clapperboard,
  Loader2,
  Minus,
  SlidersHorizontal,
  PenLine,
  Play,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router";

import type { Project, Round, StepRun, StepRunStatus } from "@/api/marketing/type";
import { ChromePill, ChromeSeparator } from "@/components/canvas/chrome/chrome";
import { CreditAmount } from "@/components/credit-mark";
import { PLATFORM_ICON } from "@/components/marketing/composer-menus";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useMarketingOptions } from "@/hooks/use-marketing-options";
import { cn } from "@/lib/utils";
import { CreditsPill } from "@/components/canvas-workbench/canvas-account-toolbar";
import { platformName, STEP_NAME } from "@/utils/marketing/options";
import { methodLabel, renderAllState } from "@/utils/marketing/script";
import { splitStepLevels, STEP_STATUS_LABEL } from "@/utils/marketing/status";

import { RoundSettingsMenus } from "./round-settings";
import type { MarketingActions } from "./use-actions";

const STEP_ICON: Record<StepRunStatus, LucideIcon> = {
  queued: CircleDashed,
  running: Loader2,
  succeeded: Check,
  failed: CircleX,
  skipped: Minus,
  canceled: Minus,
  reused: Check,
};

const STEP_TONE: Record<StepRunStatus, string> = {
  queued: "text-muted-foreground",
  running: "text-status-running",
  succeeded: "text-status-success",
  reused: "text-status-success",
  failed: "text-destructive",
  skipped: "text-muted-foreground",
  canceled: "text-muted-foreground",
};

/** 环节进度：第一层事实卡 ∥ 拆解，第二层跟拍 ∥ 创意；悬停写状态与方法 */
function StepsBar({ steps }: { steps: StepRun[] }) {
  const { t } = useTranslation("home");
  const [first, second] = splitStepLevels(steps);
  const chip = (item: StepRun) => {
    const Icon = STEP_ICON[item.status];
    return (
      <span
        key={item.step}
        title={t("marketingPage.methodWithStatus", {
          step: STEP_NAME[item.step],
          status: STEP_STATUS_LABEL[item.status],
          method: methodLabel(item.method),
        })}
        className="inline-flex items-center gap-1 px-1 text-[12.5px]"
      >
        <Icon
          className={cn(
            "size-3.5",
            STEP_TONE[item.status],
            item.status === "running" && "motion-safe:animate-spin",
          )}
        />
        {STEP_NAME[item.step]}
      </span>
    );
  };
  return (
    <span data-slot="marketing-steps" className="inline-flex flex-wrap items-center gap-0.5">
      {first.map(chip)}
      {first.length > 0 && second.length > 0 && (
        <ChevronRight className="text-muted-foreground size-3.5" aria-hidden />
      )}
      {second.map(chip)}
    </span>
  );
}

/** 细描边的小胶囊（本轮参数） */
function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="ring-chrome-border text-foreground/85 inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] whitespace-nowrap tabular-nums ring-1 [&_svg]:size-3.5">
      {children}
    </span>
  );
}

/**
 * 创作台顶栏：返回、商品名（点开编辑事实卡）、轮次切换（最新在左）、本轮参数（模型与分辨率可改）、环节进度
 * （写脚本中带阶段文字和取消）、全部出片、再写一轮、积分与主题。
 */
export function TopBar({
  project,
  round,
  available,
  actions,
  composerOpen,
  onRound,
  onEditFacts,
  onComposer,
}: {
  project: Project;
  round: Round | undefined;
  available: number | null;
  actions: MarketingActions;
  composerOpen: boolean;
  onRound: (roundId: string) => void;
  onEditFacts: () => void;
  onComposer: () => void;
}) {
  const { t } = useTranslation("home");
  const narrow = !useMediaQuery("(min-width: 1024px)");
  const expanded = useMediaQuery("(min-width: 1500px)");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { platforms } = useMarketingOptions();
  const all = round ? renderAllState(round, available) : null;
  const waitingForEdits = round?.scripts.some((script) => !!actions.narrations[script.id]);
  const settings = round?.settings;
  const PlatformIcon = settings
    ? (PLATFORM_ICON[settings.platform] ?? PLATFORM_ICON.generic)
    : null;

  const spec = round && settings && PlatformIcon && (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <Chip>
        <PlatformIcon />
        {platformName(settings.platform, platforms)}
      </Chip>
      <RoundSettingsMenus
        project={project}
        round={round}
        actions={actions}
        onComposer={() => {
          setSettingsOpen(false);
          if (!composerOpen) onComposer();
        }}
      />
      <Chip>
        {settings.language === "en"
          ? t("marketingPage.englishNarration")
          : t("marketingPage.chineseNarration")}
      </Chip>
      {round.refVideo && (
        <Chip>
          <Clapperboard />
          {t("marketingPage.referenceDuration", { seconds: Math.round(round.refVideo.duration) })}
        </Chip>
      )}
    </div>
  );
  return (
    <header
      data-slot="marketing-top-bar"
      className="bg-chrome ring-chrome-border flex shrink-0 flex-wrap items-center gap-2 rounded-[22px] px-2.5 py-2 ring-1 backdrop-blur-xl max-lg:gap-1 max-lg:rounded-[18px] max-lg:p-1.5"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("marketingPage.backToStudio")}
        title={t("marketingPage.backToStudio")}
        nativeButton={false}
        render={<Link to="/marketing" />}
      >
        <ArrowLeft />
      </Button>
      <Logo size={23} className="text-beam shrink-0 max-[360px]:hidden" />
      <button
        type="button"
        onClick={onEditFacts}
        disabled={!project.product}
        title={t("marketingPage.editFacts")}
        className="hover:bg-chrome-hover focus-visible:ring-ring/50 min-w-0 max-w-48 truncate rounded-lg max-lg:max-w-none max-lg:flex-1 max-lg:text-sm px-1.5 py-0.5 text-[15px] font-bold outline-none focus-visible:ring-2 disabled:hover:bg-transparent"
      >
        {project.title}
      </button>

      {project.rounds.length > 0 &&
        (narrow || project.rounds.length > 3 ? (
          <select
            value={round?.id ?? project.rounds[0].id}
            aria-label={t("marketingPage.rounds")}
            className="bg-chrome-hover h-8 max-w-28 rounded-full px-2 text-xs font-medium focus-visible:ring-2 focus-visible:ring-beam"
            onChange={(event) => onRound(event.target.value)}
          >
            {project.rounds.map((item) => (
              <option key={item.id} value={item.id}>
                {t("marketingPage.roundNumber", { number: item.no })}
              </option>
            ))}
          </select>
        ) : (
          <>
            <ChromeSeparator />
            <ChromePill
              className="h-9 shadow-none"
              role="radiogroup"
              onKeyDown={moveChoice}
              aria-label={t("marketingPage.rounds")}
            >
              {project.rounds.map((item) => {
                const active = item.id === round?.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    tabIndex={active ? 0 : -1}
                    aria-checked={active}
                    onClick={() => onRound(item.id)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12.5px] whitespace-nowrap transition-colors",
                      active
                        ? "bg-chrome-hover ring-chrome-border text-foreground ring-1"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.status === "scripting" && (
                      <Loader2 className="size-3.5 motion-safe:animate-spin" />
                    )}
                    {item.status === "failed" && <CircleX className="text-destructive size-3.5" />}
                    {t("marketingPage.roundNumber", { number: item.no })}
                  </button>
                );
              })}
            </ChromePill>
          </>
        ))}

      {spec &&
        (expanded ? (
          spec
        ) : (
          <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
            <PopoverTrigger
              aria-label={t("marketingPage.roundSettings")}
              title={t("marketingPage.roundSettings")}
              className="hover:bg-chrome-hover data-popup-open:bg-beam/10 inline-flex h-8 items-center gap-1.5 rounded-full px-2 text-xs font-medium focus-visible:ring-2 focus-visible:ring-beam"
            >
              <SlidersHorizontal className="size-4" />
              <span className="max-lg:hidden">{t("marketingPage.roundSettings")}</span>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={10}
              className="home-theme w-[min(340px,calc(100vw-20px))] gap-3 rounded-2xl p-4"
            >
              <PopoverTitle>{t("marketingPage.roundSettings")}</PopoverTitle>
              {spec}
              {narrow && round && round.steps.length > 0 && <StepsBar steps={round.steps} />}
              {narrow && (
                <div className="flex items-center justify-between">
                  <CreditsPill />
                  <ThemeToggle />
                </div>
              )}
            </PopoverContent>
          </Popover>
        ))}
      {narrow && <div className="h-0 basis-full" />}
      {round && round.steps.length > 0 && (
        <>
          {!narrow && (
            <>
              <ChromeSeparator />
              <StepsBar steps={round.steps} />
            </>
          )}
          {round.status === "scripting" && (
            <>
              {round.stage && (
                <span className="text-muted-foreground min-w-0 truncate text-[12.5px] max-lg:flex-1">
                  {round.stage}
                </span>
              )}
              <Button
                variant="ghost"
                size="xs"
                disabled={actions.busy[`cancel:${round.id}`]}
                onClick={() => void actions.cancelRound(round)}
              >
                {t("marketingPage.cancel")}
              </Button>
            </>
          )}
        </>
      )}

      <span className="flex-1 max-lg:hidden" />
      {round && all?.show && (
        <Button
          size="sm"
          disabled={waitingForEdits || all.disabled || actions.busy[`render-all:${round.id}`]}
          className="max-lg:flex-1 max-lg:rounded-full"
          title={
            waitingForEdits
              ? t("marketingPage.waitForLines")
              : all.reason || t("marketingPage.renderCount", { count: all.count })
          }
          onClick={() => void actions.renderAll(round)}
        >
          {actions.busy[`render-all:${round.id}`] ? (
            <Loader2 className="motion-safe:animate-spin" />
          ) : (
            <Play />
          )}
          {t("marketingPage.renderAll")}
          <CreditAmount className="opacity-70">{all.credits}</CreditAmount>
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        aria-expanded={composerOpen}
        onClick={onComposer}
        className={cn("max-lg:flex-1 max-lg:rounded-full", composerOpen && "bg-chrome-hover")}
      >
        <PenLine />
        {t("marketingPage.newRound")}
      </Button>
      {!narrow && (
        <>
          <CreditsPill />
          <ThemeToggle />
        </>
      )}
    </header>
  );
}
