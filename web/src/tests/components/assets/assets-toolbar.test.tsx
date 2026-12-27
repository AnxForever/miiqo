import { beforeAll, describe, expect, test } from "bun:test";
import { JSDOM } from "jsdom";
import { renderToStaticMarkup } from "react-dom/server";

import { AssetMasonry } from "@/components/assets/asset-grid";
import type { AssetsToolbar as AssetsToolbarType } from "@/components/assets/assets-toolbar";

describe("资产页工具条", () => {
  let AssetsToolbar: typeof AssetsToolbarType;

  beforeAll(async () => {
    const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const { window } = new JSDOM();
    Object.defineProperty(globalThis, "window", { value: window, configurable: true });
    try {
      ({ AssetsToolbar } = await import("@/components/assets/assets-toolbar"));
    } finally {
      if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
      else Reflect.deleteProperty(globalThis, "window");
      window.close();
    }
  });

  test("是一条半透明胶囊，内容放在里面", () => {
    const out = renderToStaticMarkup(
      <AssetsToolbar>
        <button type="button">图片</button>
      </AssetsToolbar>,
    );
    expect(out).toContain('data-slot="assets-toolbar"');
    expect(out).toContain("bg-chrome");
    expect(out).toContain("rounded-full");
    expect(out).toContain("图片");
  });

  test("浏览器环境移除后，服务端首屏仍然只渲染主工具条", () => {
    const out = renderToStaticMarkup(
      <AssetsToolbar>
        <span>筛选</span>
      </AssetsToolbar>,
    );
    expect(out).not.toContain('data-slot="assets-toolbar-mini"');
    expect(out.split("筛选").length - 1).toBe(1);
  });
});

describe("资产页瀑布流容器", () => {
  test("按列排，卡片不被拆到两列", () => {
    const out = renderToStaticMarkup(
      <AssetMasonry>
        <div>a</div>
      </AssetMasonry>,
    );
    expect(out).toContain('data-slot="asset-masonry"');
    expect(out).toContain("columns-2");
    expect(out).toContain("break-inside-avoid");
  });
});

test("搜索可用按钮清空并回到输入框，中文选词期间 Esc 不丢失搜索词", async () => {
  const { installDom } = await import("@/tests/helpers/dom");
  const { useState } = await import("react");
  const { AssetSearch } = await import("@/components/assets/asset-search");
  const dom = await installDom();
  function SearchField() {
    const [text, setText] = useState("海岸");
    return <AssetSearch value={text} onChange={setText} placeholder="搜索提示词" />;
  }
  const view = await dom.mount(<SearchField />);
  try {
    const field = view.container.querySelector("input")!;
    await dom.act(() => {
      field.dispatchEvent(
        new dom.win.KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true }),
      );
    });
    expect(field.value).toBe("海岸");
    await dom.click(view.container.querySelector('button[aria-label="清空搜索"]'));
    expect(field.value).toBe("");
    expect(document.activeElement).toBe(field);
    expect(view.container.querySelector("button")).toBeNull();
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("组词过程中只展示临时输入，确认后开始搜索并点亮光迹", async () => {
  const { installDom } = await import("@/tests/helpers/dom");
  const { AssetSearch } = await import("@/components/assets/asset-search");
  const { useState } = await import("react");
  const dom = await installDom();
  const queries: string[] = [];
  function Host() {
    const [text, setText] = useState("");
    return (
      <AssetSearch
        value={text}
        placeholder="搜索"
        onChange={(next) => {
          queries.push(next);
          setText(next);
        }}
      />
    );
  }
  const view = await dom.mount(<Host />);
  try {
    const input = view.container.querySelector("input")!;
    await dom.act(async () => {
      input.dispatchEvent(new dom.win.CompositionEvent("compositionstart", { bubbles: true }));
    });
    await dom.type(input, "hai");
    expect(input.value).toBe("hai");
    expect(queries).toEqual([]);
    await dom.type(input, "海");
    await dom.act(async () => {
      input.dispatchEvent(
        new dom.win.CompositionEvent("compositionend", { bubbles: true, data: "海" }),
      );
    });
    expect(queries).toEqual(["海"]);
    expect(
      view.container.querySelector('[data-slot="writing-light"]')?.hasAttribute("data-writing"),
    ).toBe(true);
  } finally {
    await view.unmount();
    dom.restore();
  }
});
