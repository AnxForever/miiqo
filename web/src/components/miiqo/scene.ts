import { create } from "zustand";
import { scenes, type Scene } from "./art";

const STORAGE_KEY = "miiqo-scene";
const schedule = [
  { hour: 6, scene: "sky" },
  { hour: 17, scene: "sunset" },
  { hour: 19, scene: "night" },
] as const;

type SceneMode = Scene | "auto";

/** 使用访客当地的整点，跨日也按当地次日清晨计算，避免夏令时偏差。 */
function localScene() {
  const now = new Date();
  const hour = now.getHours();
  const scene = schedule.findLast((item) => item.hour <= hour)?.scene ?? "night";
  const next = schedule.find((item) => item.hour > hour)?.hour ?? 24 + schedule[0].hour;
  const delay = new Date(now).setHours(next, 0, 0, 0) - now.getTime();
  return { scene, delay };
}

function readMode(): SceneMode {
  try {
    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    return scenes.find((value) => value === stored) ?? "auto";
  } catch {
    return "auto";
  }
}

function selection(mode: SceneMode) {
  return { mode, scene: mode === "auto" ? localScene().scene : mode };
}

/** 菜单记录选择方式，背景和字标始终拿到具体场景。 */
export const useScene = create<{
  mode: SceneMode;
  scene: Scene;
  choose: (mode: SceneMode) => void;
}>((set) => ({
  mode: "auto",
  scene: "sky",
  choose(mode) {
    set(selection(mode));
    try {
      if (mode === "auto") window.sessionStorage.removeItem(STORAGE_KEY);
      else window.sessionStorage.setItem(STORAGE_KEY, mode);
    } catch {
      /** 隐私模式下保留内存中的选择。 */
    }
  },
}));

/** 保持服务端和水合时的初始快照一致，浏览器首屏直接使用本标签页的场景。 */
if (typeof window !== "undefined") useScene.setState(selection(readMode()));

/** 只等待下一个切换点。标签页恢复可见或窗口重新聚焦时，按当前时钟重新安排。 */
export function followLocalTime() {
  let timer: number | undefined;
  function sync() {
    window.clearTimeout(timer);
    const current = useScene.getState();
    if (current.mode !== "auto" || document.hidden) return;
    const { scene, delay } = localScene();
    if (current.scene !== scene) useScene.setState({ scene });
    timer = window.setTimeout(sync, delay);
  }

  sync();
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("focus", sync);
  window.addEventListener("pageshow", sync);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", sync);
    window.removeEventListener("focus", sync);
    window.removeEventListener("pageshow", sync);
  };
}
