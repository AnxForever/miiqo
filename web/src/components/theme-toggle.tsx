import { Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useSettingsStore } from "@/store/settings";

/**
 * 顶栏右上角的深浅色切换：图标是当前主题，点一下切到另一个。
 * 首页和后台共用；设置里选了“跟随系统”时，按系统当前的深浅色判断，点一下就锁定成相反的那个。
 */
export function ThemeToggle() {
  const { t } = useTranslation();
  const theme = useSettingsStore((state) => state.theme);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  const dark = theme === "system" ? systemDark : theme === "dark";

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="rounded-full"
      aria-label={dark ? t("theme.toLight") : t("theme.toDark")}
      onClick={() => updateSettings("theme", dark ? "light" : "dark")}
    >
      {dark ? <Moon /> : <Sun />}
    </Button>
  );
}
