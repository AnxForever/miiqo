import { useCallback } from "react";
import { useStore, type ReactFlowState } from "@xyflow/react";

import {
  DEFAULT_PANEL_HEIGHT,
  PANEL_OFFSET,
  PANEL_WIDTH,
  panelLayout,
  type PanelPlacement as PanelSide,
} from "@/utils/canvas/panel-layout";
import { DEFAULT_NODE_SIZE } from "@/utils/canvas/placement";

/** 面板与节点的间距 */
export { PANEL_OFFSET };

export type PanelPlacement = {
  /** 面板宽度（屏幕像素） */
  width: number;
  /** 水平方向要挪多少才不出视口 */
  shift: number;
  /** 面板在节点下方还是翻到上方 */
  placement: PanelSide;
};

const DEFAULT_PLACEMENT = `${PANEL_WIDTH}|0|bottom`;

/**
 * 生成面板的摆法（设计稿 6.4）：
 * 宽度固定 680，不随画布缩放变化；左右贴住视口边缘留 12px，算法见 panelLayout。
 * 节点下方空间不足时翻到上方，并避开顶栏和底部工具条。
 * 选择器返回字符串，只有摆法真的变了才重渲染。
 * @param nodeId 节点 id
 * @param panelHeight 面板实际高度（屏幕像素）；还没量到时用兜底值
 */
export function usePanelPlacement(nodeId: string, panelHeight?: number): PanelPlacement {
  const height = panelHeight && panelHeight > 0 ? panelHeight : DEFAULT_PANEL_HEIGHT;
  const selector = useCallback(
    (state: ReactFlowState) => {
      const node = state.nodeLookup.get(nodeId);
      if (!node) return DEFAULT_PLACEMENT;
      const [tx, ty, zoom] = state.transform;
      const { width, shift, placement } = panelLayout({
        nodeWidth: (node.measured.width ?? DEFAULT_NODE_SIZE.width) * zoom,
        nodeLeft: node.internals.positionAbsolute.x * zoom + tx,
        nodeTop: node.internals.positionAbsolute.y * zoom + ty,
        nodeHeight: (node.measured.height ?? DEFAULT_NODE_SIZE.height) * zoom,
        viewportWidth: state.width,
        viewportHeight: state.height,
        panelHeight: height,
      });

      return `${Math.round(width)}|${Math.round(shift)}|${placement}`;
    },
    [height, nodeId],
  );
  const [width, shift, placement] = useStore(selector).split("|");
  return {
    width: Number(width),
    shift: Number(shift),
    placement: placement === "top" ? "top" : "bottom",
  };
}

/** 画布正在被拖或框选：浮层淡下去、不吃指针，免得挡住视线 */
export function usePaneBusy() {
  return useStore((state: ReactFlowState) => state.paneDragging || state.userSelectionActive);
}

/** 正在框选（鼠标还没松开）：这时选中谁都不算数，浮层一律不出，松手后按最终选区决定 */
export function useMarqueeSelecting() {
  return useStore((state: ReactFlowState) => state.userSelectionActive);
}

/** 这个节点自己正在被拖：浮层整个收起，松手再出来 */
export function useNodeDragging(nodeId: string) {
  return useStore(
    useCallback((state: ReactFlowState) => !!state.nodeLookup.get(nodeId)?.dragging, [nodeId]),
  );
}
