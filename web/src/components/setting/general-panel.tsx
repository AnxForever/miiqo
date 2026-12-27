import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";

import type { ThemeSetting } from "@/lib/theme";
import { useSettingsStore } from "@/store";

import { Segmented, SettingRow } from "./setting-controls";

const THEMES: ThemeSetting[] = ["system", "light", "dark"];

/** 通用设置：外观与提示 */
export function GeneralPanel({ showHintsSetting }: { showHintsSetting: boolean }) {
  const { t } = useTranslation("editor");
  const theme = useSettingsStore((state) => state.canvasTheme);
  const showHints = useSettingsStore((state) => state.showHints);
  const updateSettings = useSettingsStore((state) => state.updateSettings);

  return (
    <>
      <SettingRow title={t("canvasTheme.title")}>
        <Segmented
          value={theme}
          options={THEMES.map((value) => ({ value, label: t(`canvasTheme.${value}`) }))}
          onChange={(value) => updateSettings("canvasTheme", value)}
        />
      </SettingRow>

      {showHintsSetting && (
        <SettingRow title="操作提示" hint="空画布时顶部那条快捷键提示">
          <Switch
            aria-label="操作提示"
            checked={showHints}
            onCheckedChange={(checked) => updateSettings("showHints", checked)}
          />
        </SettingRow>
      )}
    </>
  );
}
