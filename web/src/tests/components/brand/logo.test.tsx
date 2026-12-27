import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { Logo } from "@/components/brand/logo";

describe("米可兔标志", () => {
  test("画布菜单、营销顶栏和深色背景使用同一张全彩兔头", () => {
    for (const size of [23, 30, 32]) {
      const html = renderToStaticMarkup(<Logo size={size} bright={size === 32} />);
      expect(html).toContain('data-slot="logo"');
      expect(html).toContain('src="/miiqo.png"');
      expect(html).toContain(`width="${size}"`);
      expect(html).toContain(`height="${size}"`);
      expect(html).not.toContain("<svg");
      expect(html).not.toContain("logo-anim");
    }
  });

  test("路由与工作室加载中兔头有动效，读屏器只播报外层状态", () => {
    for (const size of [42, 56]) {
      const html = renderToStaticMarkup(<Logo animated size={size} className="mx-auto" />);
      expect(html).toContain('src="/miiqo.png"');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain('alt=""');
      expect(html).toContain("logo-anim");
      expect(html).toContain("mx-auto");
    }
  });
});
