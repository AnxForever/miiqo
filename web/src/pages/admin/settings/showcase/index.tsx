import { useTranslation } from "react-i18next";
import { useState, type ReactNode } from "react";
import { Clapperboard, ImageIcon, Minus, Plus, Upload } from "lucide-react";

import board from "@/assets/auth/board.webp";
import sleep from "@/assets/auth/sleep.webp";
import { TypedPrompt } from "@/components/showcase/showcase-caption";
import type { ShowcaseAdminItem, ShowcaseSettings } from "@/api/admin/showcase/type";
import { EmptyState, EmptyStateActions, EmptyStateTitle } from "@/components/admin-ui/empty-state";
import { Notice } from "@/components/admin-ui/notice";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderHeading,
  PageHeaderTitle,
} from "@/components/admin-ui/page-header";
import { ShowcaseLayers } from "@/components/showcase/showcase-layers";
import { ShowcaseProgress } from "@/components/showcase/showcase-progress";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { GLASS_PANEL } from "@/components/admin-ui/glass";
import { cn } from "@/lib/utils";
import { useShowcasePlayer } from "@/hooks/use-showcase-player";
import { useAdminStore } from "@/store/admin";
import { canManageInfra } from "@/utils/admin/role";
import { CLIP_SECONDS_MAX, CLIP_SECONDS_MIN } from "@/utils/showcase/rules";

import { ReadOnlyNotice } from "../../shared";
import { SettingsError } from "../settings-state";
import { ShowcaseLibrary } from "./showcase-library";
import { ShowcaseList } from "./showcase-list";
import { ShowcaseSheet } from "./showcase-sheet";
import { useShowcaseAdmin } from "./use-showcase-admin";

/** 启用的作品超过这个数，访客就很难看完一轮，提示精简 */
const RECOMMENDED_MAX = 8;

/** 抽屉的状态：关闭、上传新视频（item 为 null）、编辑某一条 */
type SheetState = { open: boolean; item: ShowcaseAdminItem | null };

/** 面板标题行：左标题，右辅助说明（设计稿 panel-head） */
function PanelHead({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b py-3.5">
      <CardTitle className="text-sm">{title}</CardTitle>
      {aside && (
        <span role="status" className="text-muted-foreground text-xs tabular-nums">
          {aside}
        </span>
      )}
    </CardHeader>
  );
}

/**
 * 实时预览：和登录页用同一个播放器，只播启用的作品。
 * 改动保存后立刻生效，所以这里直接读服务端返回的列表和设置。
 */
function ShowcasePreview({
  items,
  settings,
}: {
  items: ReturnType<typeof useShowcaseAdmin>["playerItems"];
  settings: ShowcaseSettings;
}) {
  const { t } = useTranslation("admin");
  const player = useShowcasePlayer(
    settings.show_on_login ? items : [],
    settings.clip_seconds,
    settings.poster_only_on_save_data,
  );
  const playing = settings.show_on_login && items.length > 0;

  const note = playing
    ? t("showcase.previewDuration", {
        count: items.length,
        seconds: items.length * settings.clip_seconds,
      })
    : undefined;
  return (
    <Card className={cn(GLASS_PANEL, "min-w-0 gap-0 py-0")}>
      <PanelHead title={t("showcase.preview")} aside={note} />
      <CardContent className="py-4">
        <div className="bg-stage text-on-stage relative isolate aspect-video overflow-hidden rounded-2xl">
          {playing && player.current ? (
            <>
              <ShowcaseLayers player={player} />
              <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
              <div className="pointer-events-none absolute inset-x-4 bottom-3 z-10 text-white">
                {player.current.modelLabel && (
                  <p className="truncate text-xs text-white/85">{player.current.modelLabel}</p>
                )}
                <TypedPrompt
                  key={JSON.stringify([player.current.id, player.current.prompt])}
                  text={player.current.prompt}
                  instant={player.reducedMotion}
                  paused={player.paused || player.hidden}
                  compact
                />
              </div>
            </>
          ) : (
            <div className="absolute inset-0 grid place-content-center justify-items-center gap-2 bg-linear-to-br from-sky-300/25 via-indigo-300/20 to-orange-300/25 p-4 text-center">
              <img
                src={sleep}
                alt=""
                className="size-18 object-contain motion-safe:animate-in motion-safe:fade-in"
              />
              <p className="text-sm font-medium">
                {t(settings.show_on_login ? "showcase.defaultPreview" : "showcase.loginOff")}
              </p>
            </div>
          )}
        </div>
        {playing && (
          <ShowcaseProgress player={player} tone="plain" className="mt-2.5 justify-between" />
        )}
      </CardContent>
    </Card>
  );
}

/** 一行设置：左边标题，右边控件；行与行之间一条细线（设计稿 set-row） */
function SettingRow({
  title,
  htmlFor,
  children,
}: {
  title: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 not-first:border-t">
      <label htmlFor={htmlFor} className="block text-sm font-medium">
        {title}
      </label>
      {children}
    </div>
  );
}

/** 轮播设置：每条时长、登录页开关、省流量开关。每改一项就立即保存 */
function SettingsPanel({
  settings,
  canWrite,
  saveState,
  onChange,
}: {
  settings: ShowcaseSettings;
  canWrite: boolean;
  saveState: ReturnType<typeof useShowcaseAdmin>["settingsStatus"];
  onChange: (next: ShowcaseSettings) => void;
}) {
  const { t } = useTranslation("admin");
  const setSeconds = (seconds: number) => {
    if (seconds < CLIP_SECONDS_MIN || seconds > CLIP_SECONDS_MAX) return;
    onChange({ ...settings, clip_seconds: seconds });
  };

  return (
    <Card className={cn(GLASS_PANEL, "gap-0 py-0")}>
      <PanelHead
        title={t("showcase.carouselSettings")}
        aside={
          saveState === "saving"
            ? t("showcase.saving")
            : saveState === "saved"
              ? t("showcase.synced")
              : undefined
        }
      />
      <CardContent className="py-1.5">
        {saveState === "error" && (
          <Notice tone="warning" className="my-2">
            {t("showcase.settingsFailed")}
          </Notice>
        )}
        <SettingRow title={t("showcase.clipLength")}>
          <div className="border-border inline-flex shrink-0 items-center overflow-hidden rounded-xl border">
            <button
              type="button"
              aria-label={t("showcase.decreaseSecond")}
              disabled={!canWrite || settings.clip_seconds <= CLIP_SECONDS_MIN}
              onClick={() => setSeconds(settings.clip_seconds - 1)}
              className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 grid size-9 place-items-center outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <Minus className="size-4" />
            </button>
            <output className="w-11 text-center text-sm tabular-nums">
              {t("showcase.duration", { seconds: settings.clip_seconds })}
            </output>
            <button
              type="button"
              aria-label={t("showcase.increaseSecond")}
              disabled={!canWrite || settings.clip_seconds >= CLIP_SECONDS_MAX}
              onClick={() => setSeconds(settings.clip_seconds + 1)}
              className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 grid size-9 place-items-center outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <Plus className="size-4" />
            </button>
          </div>
        </SettingRow>
        <SettingRow title={t("showcase.playOnLogin")} htmlFor="showcase-on-login">
          <Switch
            id="showcase-on-login"
            checked={settings.show_on_login}
            disabled={!canWrite}
            onCheckedChange={(checked) => onChange({ ...settings, show_on_login: checked })}
          />
        </SettingRow>
        <SettingRow title={t("showcase.saveData")} htmlFor="showcase-save-data">
          <Switch
            id="showcase-save-data"
            checked={settings.poster_only_on_save_data}
            disabled={!canWrite}
            onCheckedChange={(checked) =>
              onChange({ ...settings, poster_only_on_save_data: checked })
            }
          />
        </SettingRow>
      </CardContent>
    </Card>
  );
}

/**
 * 登录页展示（/admin/settings/showcase，设计稿「后台 · 登录页展示」）：
 * 左边是展示作品列表，右边是实时预览和轮播设置；顶部两个入口：上传视频、从素材库添加。
 * super_admin 可改，admin 只读。排序与轮播设置在各自面板内提示保存状态。
 */
export default function ShowcaseSettingsPage() {
  const { t } = useTranslation("admin");
  const role = useAdminStore((state) => state.role);
  const canWrite = canManageInfra(role);
  const admin = useShowcaseAdmin();
  const [sheet, setSheet] = useState<SheetState>({ open: false, item: null });
  const [libraryOpen, setLibraryOpen] = useState(false);
  const { view, status } = admin;
  const enabledCount = view?.items.filter((item) => item.enabled).length ?? 0;

  return (
    <div className="h-full overflow-y-auto">
      <main className="@container/showcase mx-auto max-w-[1500px] px-4 py-6 lg:px-6">
        <PageHeader>
          <PageHeaderHeading>
            <PageHeaderTitle className="flex items-center gap-2">
              <Clapperboard className="size-5" aria-hidden />
              {t("showcase.title")}
            </PageHeaderTitle>
          </PageHeaderHeading>
          {canWrite && (
            <PageHeaderActions className="flex-wrap">
              <Button
                disabled={!view}
                variant="outline"
                className="rounded-full"
                onClick={() => setSheet({ open: true, item: null })}
              >
                <Upload />
                {t("showcase.uploadVideo")}
              </Button>
              <Button
                disabled={!view}
                className="rounded-full"
                onClick={() => setLibraryOpen(true)}
              >
                <ImageIcon />
                {t("showcase.addFromLibrary")}
              </Button>
            </PageHeaderActions>
          )}
        </PageHeader>

        {!canWrite && <ReadOnlyNotice className="mb-4" what={t("showcase.editShowcase")} />}

        {status === "loading" && (
          <Skeleton className="h-80 w-full rounded-xl motion-reduce:animate-none" />
        )}
        {status === "error" && <SettingsError onRetry={() => void admin.reload()} />}
        {status === "ready" && view && (
          <div className="grid min-w-0 items-start gap-5 @min-[900px]/showcase:grid-cols-[minmax(0,1fr)_minmax(320px,34%)]">
            <Card className={cn(GLASS_PANEL, "gap-0 py-0")}>
              <PanelHead
                title={t("showcase.showcaseClips")}
                aside={
                  view.items.length > 0 &&
                  (admin.orderStatus === "error" ? (
                    <span className="text-status-warning">{t("showcase.orderFailed")}</span>
                  ) : (
                    <>
                      {admin.orderStatus === "saving" && t("showcase.saving") + " · "}
                      {admin.orderStatus === "saved" && t("showcase.reordered") + " · "}
                      {t("showcase.enabledCount", {
                        enabled: enabledCount,
                        total: view.items.length,
                      })}
                    </>
                  ))
                }
              />
              {view.settings.show_on_login && view.items.length > 0 && enabledCount === 0 && (
                <Notice tone="warning" className="mx-3 mt-3 w-auto">
                  {t("showcase.defaultBackground")}
                </Notice>
              )}
              {enabledCount > RECOMMENDED_MAX && (
                <Notice tone="warning" className="m-3 mb-0 w-auto">
                  {t("showcase.recommendation", {
                    enabled: enabledCount,
                    recommended: RECOMMENDED_MAX,
                  })}
                </Notice>
              )}
              {view.items.length === 0 ? (
                <EmptyState className="m-4 border-0">
                  <img
                    src={board}
                    alt=""
                    width={96}
                    height={96}
                    className="size-24 object-contain motion-safe:animate-in motion-safe:fade-in"
                  />
                  <EmptyStateTitle>{t("showcase.empty")}</EmptyStateTitle>
                  {canWrite && (
                    <EmptyStateActions>
                      <Button
                        disabled={!view}
                        className="rounded-full"
                        onClick={() => setLibraryOpen(true)}
                      >
                        <ImageIcon />
                        {t("showcase.addFromLibrary")}
                      </Button>
                    </EmptyStateActions>
                  )}
                </EmptyState>
              ) : (
                <ShowcaseList
                  items={view.items}
                  busyIds={admin.busyIds}
                  canWrite={canWrite}
                  onReorder={(items) => void admin.reorder(items)}
                  onToggle={(item) => void admin.toggleEnabled(item)}
                  onEdit={(item) => setSheet({ open: true, item })}
                  onRemove={(item) => void admin.remove(item)}
                />
              )}
            </Card>

            <div className="grid min-w-0 gap-5 @min-[900px]/showcase:sticky @min-[900px]/showcase:top-5">
              <ShowcasePreview items={admin.playerItems} settings={view.settings} />
              <SettingsPanel
                settings={view.settings}
                canWrite={canWrite}
                saveState={admin.settingsStatus}
                onChange={(next) => void admin.saveSettings(next)}
              />
            </div>
          </div>
        )}

        {canWrite && (
          <>
            <ShowcaseSheet
              open={sheet.open}
              item={sheet.item}
              onClose={() => setSheet((prev) => ({ ...prev, open: false }))}
              onSaved={admin.upsert}
            />
            <ShowcaseLibrary
              open={libraryOpen}
              onClose={() => setLibraryOpen(false)}
              addedIds={new Set(view?.items.map((item) => item.asset_id))}
              onAdd={admin.addFromLibrary}
            />
          </>
        )}
      </main>
    </div>
  );
}
