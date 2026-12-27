import { useVoiceLibrary } from "@/hooks/use-voice-library";
import { voiceDisplayName } from "@/utils/assets/official-voices";
import { Music2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { AssetDto } from "@/api/asset/type";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** 打开菜单时才拉一次官方音色；资产页和画布入口共用。 */
export function useOfficialVoices() {
  const { items, status, load } = useVoiceLibrary(false);
  return { items: items ?? [], loaded: status === "ready", load, failed: status === "error" };
}

/** 菜单里的内容：独立按钮和画布引用条的「+」子菜单共用同一套文案与列表。 */
export function OfficialVoiceMenuContent({
  items,
  loaded,
  failed,
  load,
  onPick,
}: {
  items: AssetDto[];
  loaded: boolean;
  failed?: boolean;
  load?: () => void;
  onPick: (asset: AssetDto) => void;
}) {
  const { t } = useTranslation(["canvas", "editor"]);
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{t("officialVoicePicker.library")}</DropdownMenuLabel>
      {failed && (
        <DropdownMenuItem onClick={load} closeOnClick={false}>
          {t(
            items.length ? "editor:assetsUi.voiceRefreshFailed" : "editor:assetsUi.voiceLoadFailed",
          )}{" "}
          · {t("editor:assetsUi.retry")}
        </DropdownMenuItem>
      )}
      {items.length === 0 && !failed && (
        <p className="text-muted-foreground px-1.5 py-2 text-xs">
          {loaded ? t("officialVoicePicker.empty") : t("officialVoicePicker.loading")}
        </p>
      )}
      {items.map((asset) => (
        <DropdownMenuItem key={asset.id} onClick={() => onPick(asset)}>
          <span className="truncate">{voiceDisplayName(asset)}</span>
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  );
}

/**
 * 参考音频里的「音色库」入口：列出 seedance 官方参考音色，选中后把它的素材 ID
 * 交给 RefCard 的 onAdd 写进 params.audios。生成时后端按这条素材的公网地址交给各模型。
 */
export function OfficialVoicePicker({
  disabled,
  onPick,
}: {
  disabled?: boolean;
  onPick: (asset: AssetDto) => void;
}) {
  const { t } = useTranslation("canvas");
  const voices = useOfficialVoices();

  return (
    <DropdownMenu
      modal={false}
      onOpenChange={(open) => {
        if (open) voices.load();
      }}
    >
      <DropdownMenuTrigger
        disabled={disabled}
        className="border-border bg-background hover:bg-muted inline-flex h-7 items-center gap-1.5 rounded-[min(var(--radius-md),10px)] border px-2 text-xs font-medium disabled:opacity-50"
      >
        <Music2 className="size-3.5" />
        {t("officialVoicePicker.library")}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60" align="start" sideOffset={6}>
        <OfficialVoiceMenuContent {...voices} onPick={onPick} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
