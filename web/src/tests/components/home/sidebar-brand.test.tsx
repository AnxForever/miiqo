import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

import { SidebarBrand, HomeSidebarTrigger } from "@/components/home/sidebar-nav";
import { SidebarProvider } from "@/components/ui/sidebar";
import { installDom } from "@/tests/helpers/dom";

test("侧栏品牌链接展示 Miiqo Agent，折叠时只隐藏品牌文字", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <SidebarBrand to="/" />
    </MemoryRouter>,
  );
  expect(html).toContain('href="/"');
  expect(html).toContain('aria-label="Miiqo"');
  expect(html).toContain(">Miiqo</span>");
  expect(html).toContain("group-data-[collapsible=icon]:hidden");
  expect(html).toContain('data-slot="logo"');
  expect(html).toContain('data-variant="rabbit"');
  expect(html).toContain('aria-hidden="true"');
  expect(html).not.toContain('fill="currentColor"');
  // 首帧、禁用 WebGL 和减少动态时都能看到同一只兔子。
  expect(html).toContain('src="/miiqo.png"');
  expect(html).toContain("<canvas");
});

test("手机左上角兔子打开侧栏，桌面沿用独立折叠按钮", async () => {
  const dom = await installDom();
  try {
    for (const width of [390, 1366]) {
      Object.defineProperty(dom.win, "innerWidth", { value: width, configurable: true });
      const view = await dom.mount(
        <SidebarProvider>
          <HomeSidebarTrigger />
        </SidebarProvider>,
      );
      try {
        const trigger = view.container.querySelector('[data-slot="sidebar-trigger"]');
        expect(trigger).not.toBeNull();
        expect(!!trigger?.querySelector('[data-variant="rabbit"]')).toBe(width < 768);
        if (width < 768) {
          expect(trigger?.getAttribute("aria-expanded")).toBe("false");
          await dom.click(trigger);
          expect(trigger?.getAttribute("aria-expanded")).toBe("true");
        }
      } finally {
        await view.unmount();
      }
    }
  } finally {
    dom.restore();
  }
});
