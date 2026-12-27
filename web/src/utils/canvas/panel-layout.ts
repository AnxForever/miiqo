/**
 * 面板宽度（屏幕像素）：不随画布缩放变化，缩小、放大都保持这个大小。
 * 取 100% 缩放时默认节点宽 576 + 104，照参考图。
 */
export const PANEL_WIDTH = 680;
/** 离视口边缘至少留这么多 */
export const VIEWPORT_GUTTER = 12;
/** 面板与节点之间的间距（屏幕像素） */
export const PANEL_OFFSET = 16;
/** 画布顶部顶栏需要让出的高度：上方放不下面板时不翻过去 */
export const PANEL_TOP_GUTTER = 64;
/** 画布底部工具条需要让出的高度 */
export const PANEL_BOTTOM_GUTTER = 68;
/** 还没量到面板真实高度时的兜底高度 */
export const DEFAULT_PANEL_HEIGHT = 280;

export type PanelPlacement = "bottom" | "top";

/**
 * 生成面板的宽度、水平位移和上下方向（设计稿 6.4）：
 * - 宽度固定 PANEL_WIDTH，视口放不下时夹到视口宽减两边留白；
 * - 面板以节点中线为轴居中，超出视口的那部分用 shift 挪回来；
 * - 节点下方空间不足、上方放得下时翻到上方；上下都不足时选空间更大的一侧。
 * @param input 节点在屏幕上的宽度、左边缘 x，以及视口宽高（都是屏幕像素）
 */
export function panelLayout(input: {
  nodeWidth: number;
  nodeLeft: number;
  viewportWidth: number;
  /** 节点上边缘在屏幕上的 y；不给时保持旧行为，始终放下方 */
  nodeTop?: number;
  /** 节点在屏幕上的高度；不给时不做上下判断 */
  nodeHeight?: number;
  /** 画布视口高度；不给时不做上下判断 */
  viewportHeight?: number;
  /** 面板实际高度（屏幕像素） */
  panelHeight?: number;
  /** 顶部 / 底部需要让出的高度，默认避开顶栏和底部工具条 */
  topGutter?: number;
  bottomGutter?: number;
}): { width: number; shift: number; placement: PanelPlacement } {
  const { nodeWidth, nodeLeft, viewportWidth } = input;
  const width = Math.max(0, Math.min(PANEL_WIDTH, viewportWidth - VIEWPORT_GUTTER * 2));
  const left = nodeLeft + nodeWidth / 2 - width / 2;
  const right = left + width;
  const shift =
    left < VIEWPORT_GUTTER
      ? VIEWPORT_GUTTER - left
      : right > viewportWidth - VIEWPORT_GUTTER
        ? viewportWidth - VIEWPORT_GUTTER - right
        : 0;

  let placement: PanelPlacement = "bottom";
  if (
    input.nodeTop !== undefined &&
    input.nodeHeight !== undefined &&
    input.viewportHeight !== undefined
  ) {
    const panelHeight = input.panelHeight ?? DEFAULT_PANEL_HEIGHT;
    const topGutter = input.topGutter ?? PANEL_TOP_GUTTER;
    const bottomGutter = input.bottomGutter ?? PANEL_BOTTOM_GUTTER;
    const need = panelHeight + PANEL_OFFSET;
    const below = input.viewportHeight - bottomGutter - (input.nodeTop + input.nodeHeight);
    const above = input.nodeTop - topGutter;
    if (below < need) placement = above > below && above > 0 ? "top" : "bottom";
  }
  return { width, shift, placement };
}
