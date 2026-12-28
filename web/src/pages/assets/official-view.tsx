import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { useVoiceLibrary } from "@/hooks/use-voice-library";
import { VoiceLoadError } from "@/components/assets/voice-load-error";
import { Button } from "@/components/ui/button";
import { AssetGridSkeleton } from "@/components/assets/asset-grid";
import type { AssetDto } from "@/api/asset/type";
import { AssetCover } from "@/components/assets/asset-card";
import { AssetPreview, type AssetPreviewEntry } from "@/components/assets/asset-preview";
import { AssetSearch } from "@/components/assets/asset-search";
import { AssetsToolbar } from "@/components/assets/assets-toolbar";
import { FilterMenu } from "@/components/assets/filter-menu";
import { VirtualGrid } from "@/components/assets/virtual-grid";
import { EmptyMark } from "@/components/home/empty-mark";
import { TAP_CARD } from "@/lib/motion";
import {
  filterOfficialVoices,
  VOICE_GROUP_OPTIONS,
  VOICE_LANG_OPTIONS,
  voiceGroupLabel,
  voiceDisplayName,
  type VoiceGroupFilter,
  type VoiceLangFilter,
} from "@/utils/assets/official-voices";

/** 音色缩略图是 144px 头像，用网格一行多列，名字常显在下方；每列最小 116px、间距 12px，窄屏至少 3 列。 */
const VOICE_GRID_SPEC = { minCell: 116, gap: 12, minColumns: 3 };

/** 一行的估高：卡片 = 边框 2 + 内边距 12 + 方形头像（比单元格窄 14）+ 头像到名字 6 + 名字一行 15，再加行距。挂载后以量到的为准。 */
const estimateVoiceRow = (cellWidth: number) => cellWidth + 21 + VOICE_GRID_SPEC.gap;

function OfficialVoiceCard({ asset, onPreview }: { asset: AssetDto; onPreview: () => void }) {
  const reduced = useReducedMotion();
  const name = voiceDisplayName(asset);
  // 角标是子类别（男孩/女生…）；没有性别信息的音色不显示角标
  const badge = voiceGroupLabel(asset);
  return (
    <motion.button
      type="button"
      data-slot="official-voice-card"
      aria-label={name}
      whileTap={reduced ? undefined : TAP_CARD}
      onClick={onPreview}
      className="bg-card hover:bg-accent focus-visible:ring-ring/60 flex w-full min-w-0 flex-col gap-1.5 rounded-2xl border p-1.5 text-left outline-none transition-colors focus-visible:ring-2 motion-reduce:transition-none"
    >
      <span className="bg-muted relative block aspect-square w-full overflow-hidden rounded-xl">
        <AssetCover asset={asset} />
        {badge && (
          <span className="bg-cover-scrim text-cover-foreground pointer-events-none absolute top-1 right-1 rounded-full px-1.5 text-[9px] leading-4">
            {badge}
          </span>
        )}
      </span>
      <span title={name} className="block w-full truncate px-0.5 text-center text-xs leading-tight">
        {name}
      </span>
    </motion.button>
  );
}

/**
 * 资产页「音色库」：seedance 官方参考音色，系统公共素材，所有人可见。
 * 卡片显示缩略图，点开用 <audio> 试听；在画布视频节点里可作为参考音频选中。
 * 音色就是一条带公网地址的素材，所有模型都按这个地址取用。
 * 分类两个层级：大类别是语言（中文 = 方舟国内，English = BytePlus），子类别是人群（男孩/女孩/男生/女生）。
 * 搜索和个人资产库同款：素材一次取全量，筛选与搜索都在本地做，点选即时生效。
 */
export function OfficialView() {
  const { t } = useTranslation("editor");
  const { items: voices, status, load } = useVoiceLibrary();
  const [input, setInput] = useState("");
  const [lang, setLang] = useState<VoiceLangFilter>("all");
  const [group, setGroup] = useState<VoiceGroupFilter>("all");
  const [previewId, setPreviewId] = useState<string | null>(null);

  const query = input.trim();
  const filtering = query !== "" || lang !== "all" || group !== "all";
  const items = useMemo(
    () => filterOfficialVoices(voices ?? [], { query, lang, group }),
    [voices, query, lang, group],
  );

  const loading = status === "loading" && !voices?.length;
  const showEmpty = items.length === 0 && (status === "ready" || !!voices?.length);
  const entries = useMemo<AssetPreviewEntry[]>(
    () =>
      items.map((asset) => ({
        id: asset.id,
        asset,
        label: asset.fileName?.trim() ? voiceDisplayName(asset) : t("assetsUi.voice"),
      })),
    [items, t],
  );

  return (
    <div className="pt-2">
      <AssetsToolbar className="mt-4 mb-7">
        <FilterMenu
          label={t("assetsUi.voiceLanguage")}
          value={lang}
          defaultValue="all"
          groups={[{ options: VOICE_LANG_OPTIONS }]}
          onChange={(value) => setLang(value as VoiceLangFilter)}
        />
        <FilterMenu
          label={t("assetsUi.voiceGroup")}
          value={group}
          defaultValue="all"
          groups={[{ options: VOICE_GROUP_OPTIONS }]}
          onChange={(value) => setGroup(value as VoiceGroupFilter)}
        />
        <div className="ml-auto min-w-0 max-sm:w-full max-sm:[&_[data-slot=asset-search]]:w-full">
          <AssetSearch value={input} onChange={setInput} placeholder={t("assetsUi.voiceSearch")} />
        </div>
      </AssetsToolbar>

      {status === "error" && <VoiceLoadError cached={!!voices?.length} retry={load} />}
      {loading && <AssetGridSkeleton count={6} />}
      {showEmpty ? (
        filtering ? (
          <EmptyMark
            title={query ? t("assetsUi.noSearch", { query }) : t("assetsUi.emptyVoices")}
            hint={
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={() => {
                  setInput("");
                  setLang("all");
                  setGroup("all");
                }}
              >
                {t("assetsUi.clearFilters")}
              </Button>
            }
          />
        ) : (
          <EmptyMark title={t("assetsUi.noVoices")} hint={t("assetsUi.noVoicesHint")} />
        )
      ) : (
        <VirtualGrid
          data-slot="official-voice-grid"
          items={items}
          getKey={(asset) => asset.id}
          columns={VOICE_GRID_SPEC}
          estimateRowHeight={estimateVoiceRow}
          renderItem={(asset) => (
            <OfficialVoiceCard asset={asset} onPreview={() => setPreviewId(asset.id)} />
          )}
        />
      )}

      <AssetPreview
        entries={entries}
        targetId={previewId}
        onTargetChange={setPreviewId}
        onClose={() => setPreviewId(null)}
      />
    </div>
  );
}
