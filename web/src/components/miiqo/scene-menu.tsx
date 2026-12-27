import { useState } from "react";
import { Clock, Sun, Sunset, Moon } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { scenes } from "./art";
import { useScene } from "./scene";

const icons = { sky: Sun, sunset: Sunset, night: Moon, auto: Clock };

/** 登录片场与首页共用手动选景逻辑，同步设置时忽略已经过期的选择。 */
async function selectScene(selected: keyof typeof icons) {
  useScene.getState().choose(selected);
  if (selected === "auto") return;
  const { useSettingsStore } = await import("@/store/settings");
  if (useScene.getState().mode !== selected) return;
  useSettingsStore.getState().updateSettings("theme", selected === "night" ? "dark" : "light");
}

/** 弹窗内直接展示三个场景和跟随时间选项。 */
export function SceneChoices() {
  const { t } = useTranslation("home");
  const mode = useScene((state) => state.mode);
  return (
    <div className="mq-scene-choices" role="group" aria-label={t("miiqo.scene")}>
      {([...scenes, "auto"] as const).map((key) => {
        const Icon = icons[key];
        const label = t(`miiqo.${key}`);
        return (
          <button
            type="button"
            key={key}
            aria-pressed={mode === key}
            aria-label={label}
            title={label}
            onClick={() => void selectScene(key)}
          >
            <Icon aria-hidden size={18} />
            {key !== "auto" && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** 游客和登录后的首页共用此菜单。仅手动选景时同步全站明暗偏好。 */
export function SceneMenu() {
  const { t } = useTranslation("home");
  const [open, setOpen] = useState(false);
  const { scene, mode } = useScene();
  const Icon = icons[scene];

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        type="button"
        className="mq-theme"
        aria-label={t("miiqo.scene")}
        title={t("miiqo.scene")}
      >
        <Icon key={scene} size={17} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="mq-scene-menu min-w-42 rounded-2xl p-1.5"
        sideOffset={7}
      >
        <DropdownMenuRadioGroup
          value={mode}
          onValueChange={(key) => {
            const selected = key === "auto" ? "auto" : scenes.find((item) => item === key);
            if (!selected) return;
            setOpen(false);
            void selectScene(selected);
          }}
        >
          <DropdownMenuRadioItem className="min-h-10 rounded-xl" value="auto">
            <Clock />
            {t("miiqo.auto")}
          </DropdownMenuRadioItem>
          {scenes.map((key) => {
            const SceneIcon = icons[key];
            return (
              <DropdownMenuRadioItem className="min-h-10 rounded-xl" value={key} key={key}>
                <span aria-hidden className="mq-swatch" data-sky={key}>
                  <SceneIcon />
                </span>
                {t(`miiqo.${key}`)}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
