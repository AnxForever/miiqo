import { describe, expect, test } from "bun:test";

import {
  DEFAULT_PANEL_HEIGHT,
  PANEL_TOP_GUTTER,
  PANEL_WIDTH,
  panelLayout,
} from "@/utils/canvas/panel-layout";

describe("panelLayout：生成面板的宽度和水平位移", () => {
  test("面板宽度固定 680（100% 缩放时节点宽 576 + 104）", () => {
    expect(PANEL_WIDTH).toBe(680);
    expect(panelLayout({ nodeWidth: 576, nodeLeft: 400, viewportWidth: 1369 })).toEqual({
      width: 680,
      shift: 0,
      placement: "bottom",
    });
  });

  test("画布缩小时面板大小不变：节点只剩 167px 宽，面板仍是 680", () => {
    expect(panelLayout({ nodeWidth: 167, nodeLeft: 640, viewportWidth: 1369 }).width).toBe(680);
  });

  test("画布放大时面板大小也不变：节点 1152px 宽，面板仍是 680", () => {
    expect(panelLayout({ nodeWidth: 1152, nodeLeft: 100, viewportWidth: 1369 }).width).toBe(680);
  });

  test("面板以节点中线为轴居中", () => {
    // 节点 167 宽、左边在 636 → 中线 719.5；面板左边应在 379.5，所以在视口内不用位移
    expect(panelLayout({ nodeWidth: 167, nodeLeft: 636, viewportWidth: 1369 }).shift).toBe(0);
  });

  test("视口比面板还窄：宽度夹到视口减去两边各 12px", () => {
    expect(panelLayout({ nodeWidth: 300, nodeLeft: 50, viewportWidth: 400 })).toEqual({
      width: 376,
      shift: 0,
      placement: "bottom",
    });
  });

  test("面板左边出了视口：右移到离边缘 12px", () => {
    // 节点中心在 100，面板 680 宽 → 左边在 -240，要右移 252
    const { shift } = panelLayout({ nodeWidth: 576, nodeLeft: -188, viewportWidth: 1369 });
    expect(shift).toBe(252);
  });

  test("面板右边出了视口：左移到离边缘 12px", () => {
    // 节点中心在 1300，面板 680 宽 → 右边在 1640，要左移 1640 - (1369 - 12)
    const { shift } = panelLayout({ nodeWidth: 576, nodeLeft: 1012, viewportWidth: 1369 });
    expect(shift).toBe(-283);
  });
});

describe("panelLayout：上下翻转", () => {
  const base = { nodeWidth: 576, nodeLeft: 400, viewportWidth: 1369, nodeHeight: 324 };

  test("下方空间充足时保持下方", () => {
    const { placement } = panelLayout({
      ...base,
      nodeTop: 120,
      viewportHeight: 800,
      panelHeight: 300,
    });
    expect(placement).toBe("bottom");
  });

  test("下方放不下、上方放得下时翻到上方", () => {
    const { placement } = panelLayout({
      ...base,
      nodeTop: 360,
      viewportHeight: 800,
      panelHeight: 300,
    });
    // 下方剩余 800 - 68 - (360 + 324) = 48 < 316；上方 360 - 64 = 296，仍然更大
    expect(placement).toBe("top");
  });

  test("上下都不足时选空间更大的一侧", () => {
    const bottom = panelLayout({
      ...base,
      nodeTop: 80,
      viewportHeight: 600,
      panelHeight: 300,
    });
    // 上方 80 - 64 = 16，下方 600 - 68 - 404 = 128 → 留在下方
    expect(bottom.placement).toBe("bottom");

    const top = panelLayout({
      ...base,
      nodeTop: 360,
      viewportHeight: 600,
      panelHeight: 300,
    });
    // 上方 296，下方 600 - 68 - 684 = -152 → 翻到上方
    expect(top.placement).toBe("top");
  });

  test("刚好卡在底部工具条留白时按边界判断", () => {
    const nodeTop = 300;
    const viewportHeight = 800;
    // 下方剩余 108，面板高 92 + 间距 16 = 108 → 刚好放得下，留在下方
    expect(
      panelLayout({
        ...base,
        nodeTop,
        viewportHeight,
        panelHeight: 92,
      }).placement,
    ).toBe("bottom");
    // 再往下 1px，下方差 1px 放不下；上方空间更大 → 翻到上方
    expect(
      panelLayout({
        ...base,
        nodeTop: nodeTop + 1,
        viewportHeight,
        panelHeight: 92,
      }).placement,
    ).toBe("top");
  });

  test("节点贴着顶栏时不会翻到顶栏上面去", () => {
    expect(
      panelLayout({
        ...base,
        nodeTop: PANEL_TOP_GUTTER,
        viewportHeight: 400,
        panelHeight: DEFAULT_PANEL_HEIGHT,
      }).placement,
    ).toBe("bottom");
  });

  test("没有传入纵向信息时保持旧行为，始终在下方", () => {
    expect(panelLayout(base).placement).toBe("bottom");
  });
});
