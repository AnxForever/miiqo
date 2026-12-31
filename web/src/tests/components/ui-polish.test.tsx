import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import i18n from "i18next";

import { ChromeSegment } from "@/components/canvas/chrome/chrome";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { installDom, type DomEnv } from "@/tests/helpers/dom";

let dom: DomEnv;
beforeAll(async () => {
  dom = await installDom();
});
afterAll(() => dom.restore());

describe("UI 基础组件打磨回归", () => {
  test("Dialog 与 Sheet 的关闭按钮文案随当前语言切换", async () => {
    await i18n.changeLanguage("zh-CN");
    const zhView = await dom.mount(
      <>
        <Dialog open>
          <DialogContent>
            <DialogTitle>测试弹窗</DialogTitle>
            <DialogFooter showCloseButton />
          </DialogContent>
        </Dialog>
        <Sheet open>
          <SheetContent>
            <SheetTitle>测试抽屉</SheetTitle>
          </SheetContent>
        </Sheet>
      </>,
    );
    try {
      expect(
        dom.win.document.querySelector('[data-slot="dialog-close"] .sr-only')?.textContent,
      ).toBe("关闭");
      expect(
        dom.win.document.querySelector('[data-slot="dialog-footer"] button')?.textContent,
      ).toBe("关闭");
      expect(
        dom.win.document.querySelector('[data-slot="sheet-close"] .sr-only')?.textContent,
      ).toBe("关闭");
    } finally {
      await zhView.unmount();
    }

    await i18n.changeLanguage("en-US");
    const enView = await dom.mount(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Dialog</DialogTitle>
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>,
    );
    try {
      expect(
        dom.win.document.querySelector('[data-slot="dialog-close"] .sr-only')?.textContent,
      ).toBe("Close");
      expect(
        dom.win.document.querySelector('[data-slot="dialog-footer"] button')?.textContent,
      ).toBe("Close");
    } finally {
      await enView.unmount();
      await i18n.changeLanguage("zh-CN");
    }
  });

  test("ChromeSegment 将 ariaLabel 透传给 radiogroup", async () => {
    const view = await dom.mount(
      <TooltipProvider>
        <ChromeSegment
          id="test-tool"
          value="select"
          ariaLabel="画布工具"
          onValueChange={() => {}}
          items={[
            { value: "select", icon: <span>A</span>, label: "选择" },
            { value: "pan", icon: <span>H</span>, label: "抓手" },
          ]}
        />
      </TooltipProvider>,
    );
    try {
      expect(view.container.querySelector('[role="radiogroup"]')?.getAttribute("aria-label")).toBe(
        "画布工具",
      );
    } finally {
      await view.unmount();
    }
  });

  test("TrimOverlay 不再调用原生 window.confirm", () => {
    const source = readFileSync(
      join(import.meta.dir, "../../components/canvas/trim-overlay.tsx"),
      "utf8",
    );
    expect(source).not.toContain("window.confirm(");
  });

  test("SharedNodeDetails 在中英文下显示对应文案", async () => {
    const { SharedNodeDetails } = await import("@/components/canvas-editor/shared-node-details");
    await i18n.changeLanguage("zh-CN");
    const zhView = await dom.mount(
      <SharedNodeDetails
        open
        onClose={() => {}}
        data={{ label: "节点 A", kind: "text" } as never}
      />,
    );
    try {
      expect(dom.win.document.body.textContent).toContain("暂无已保存的内容");
    } finally {
      await zhView.unmount();
    }

    await i18n.changeLanguage("en-US");
    const enView = await dom.mount(
      <SharedNodeDetails
        open
        onClose={() => {}}
        data={{ label: "Node A", kind: "text" } as never}
      />,
    );
    try {
      expect(dom.win.document.body.textContent).toContain("No saved content yet");
    } finally {
      await enView.unmount();
      await i18n.changeLanguage("zh-CN");
    }
  });
});
