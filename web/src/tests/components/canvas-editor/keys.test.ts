import { describe, expect, test } from "bun:test";

import { escapeTargetKind } from "@/components/canvas-editor/keys";

const target = (over: { tagName?: string; isContentEditable?: boolean; overlay?: boolean }) => ({
  tagName: over.tagName ?? "DIV",
  isContentEditable: over.isContentEditable ?? false,
  closest: (selector: string) =>
    over.overlay && selector.includes("role=dialog") ? ({} as Element) : null,
});

describe("escapeTargetKind：Esc 逐级退出", () => {
  test("画布上：取消节点和连线选中", () => {
    expect(escapeTargetKind(target({}))).toBe("canvas");
    expect(escapeTargetKind(null)).toBe("canvas");
  });

  test("输入框和可编辑区域：先失焦，不清空内容", () => {
    expect(escapeTargetKind(target({ tagName: "INPUT" }))).toBe("editable");
    expect(escapeTargetKind(target({ tagName: "TEXTAREA" }))).toBe("editable");
    expect(escapeTargetKind(target({ isContentEditable: true }))).toBe("editable");
  });

  test("弹窗、菜单、列表里：交给浮层自己关闭", () => {
    expect(escapeTargetKind(target({ overlay: true }))).toBe("overlay");
    // 弹窗里的输入框也先由弹窗处理
    expect(escapeTargetKind(target({ overlay: true, tagName: "INPUT" }))).toBe("overlay");
  });
});
