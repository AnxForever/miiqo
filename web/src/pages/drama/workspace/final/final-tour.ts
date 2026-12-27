import i18n from "i18next";
/**
 * 成片剪辑台的新手引导：步骤表和「是否看过」的读写（设计：docs/design/成片粗剪 第 15 节）。
 * 页面元素用 `data-tour="<target>"` 标出，引导按顺序高亮；只读时跳过要编辑权限的步骤。
 */

/** 引导能高亮的页面区域 */
export type TourTarget = "media" | "main-track" | "tracks" | "edit-tools" | "preview" | "export";

/** 气泡出现在目标的哪一侧（driver.js 放不下时自己翻转） */
export type TourSide = "top" | "right" | "bottom" | "left";

/** 引导的一步 */
export interface TourStep {
  target: TourTarget;
  title: string;
  text: string;
  /** 只有能编辑时才讲 */
  edit: boolean;
  side: TourSide;
}

/** 存「看过哪一版引导」用的键 */
const KEY = "vc.drama-final-tour";

/** 引导版本：步骤大改时加 1，所有人会再看一遍 */
const VERSION = "1";

/** 主流程 6 步：素材 → 主轨 → 其他轨道 → 剪辑 → 预览 → 导出 */
export const TOUR_STEPS: readonly TourStep[] = [
  {
    target: "media",
    get title() {
      return i18n.t("timeline:tour.mediaTitle");
    },
    get text() {
      return i18n.t("timeline:tour.media");
    },
    edit: false,
    side: "right",
  },
  {
    target: "main-track",
    get title() {
      return i18n.t("timeline:tour.mainTitle");
    },
    get text() {
      return i18n.t("timeline:tour.main");
    },
    edit: true,
    side: "top",
  },
  {
    target: "tracks",
    get title() {
      return i18n.t("timeline:tour.tracksTitle");
    },
    get text() {
      return i18n.t("timeline:tour.tracks");
    },
    edit: true,
    side: "right",
  },
  {
    target: "edit-tools",
    get title() {
      return i18n.t("timeline:tour.toolsTitle");
    },
    get text() {
      return i18n.t("timeline:tour.tools");
    },
    edit: true,
    side: "bottom",
  },
  {
    target: "preview",
    get title() {
      return i18n.t("timeline:tour.previewTitle");
    },
    get text() {
      return i18n.t("timeline:tour.preview");
    },
    edit: false,
    side: "left",
  },
  {
    target: "export",
    get title() {
      return i18n.t("timeline:tour.exportTitle");
    },
    get text() {
      return i18n.t("timeline:tour.export");
    },
    edit: false,
    side: "bottom",
  },
];

/**
 * 这一次要走的步骤
 * @param readOnly 只读时跳过要编辑权限的步骤
 * @param present 目标是否在页面上；不在的步骤跳过
 */
export function tourSteps(readOnly: boolean, present: (target: TourTarget) => boolean) {
  return TOUR_STEPS.filter((step) => (!step.edit || !readOnly) && present(step.target)).map(
    (step) => {
      if (!readOnly) return step;
      if (step.target === "media") return { ...step, text: i18n.t("timeline:tour.sharedMedia") };
      if (step.target === "export")
        return {
          ...step,
          title: i18n.t("timeline:export.download"),
          text: i18n.t("timeline:tour.sharedExport"),
        };
      return step;
    },
  );
}

/** 读写「看过」用到的存储（默认 localStorage，测试可替换） */
type TourStorage = Pick<Storage, "getItem" | "setItem">;

/** 当前环境的 localStorage；拿不到为 null */
function defaultStorage(): TourStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * 是否看过当前版本的引导
 * @returns 存储不可用（隐私模式、被禁用）时也为 true：记不住就别每次进来都弹
 */
export function tourSeen(storage: TourStorage | null = defaultStorage()): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(KEY) === VERSION;
  } catch {
    return true;
  }
}

/** 记下看过当前版本的引导；写不进去就算了 */
export function markTourSeen(storage: TourStorage | null = defaultStorage()) {
  try {
    storage?.setItem(KEY, VERSION);
  } catch {
    // 存储不可用：下次 tourSeen 同样读不到，也不会再弹
  }
}

/** 高亮框的位置、大小和圆角（像素，相对视口） */
export interface TourRingBox {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
}

/**
 * 算高亮框该画在哪：和 driver.js 遮罩挖的洞一样大，四周扩出 padding，圆角不超过短边一半。
 * @param rect 被高亮元素的视口位置
 * @param padding 遮罩的 stagePadding
 * @param radius 遮罩的 stageRadius
 */
export function tourRingBox(
  rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
  padding: number,
  radius: number,
): TourRingBox {
  const width = rect.width + padding * 2;
  const height = rect.height + padding * 2;
  return {
    left: rect.left - padding,
    top: rect.top - padding,
    width,
    height,
    radius: Math.min(radius, width / 2, height / 2),
  };
}
