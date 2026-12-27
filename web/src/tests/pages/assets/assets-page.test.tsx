import { describe, expect, test } from "bun:test";
import i18n from "i18next";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

import AssetsPage from "@/pages/assets";

const html = renderToStaticMarkup(
  <MemoryRouter initialEntries={["/assets?tab=official"]}>
    <AssetsPage />
  </MemoryRouter>,
);

describe("资产页头部", () => {
  test("英文个人资产库显示本地化的备案操作", async () => {
    const { installDom } = await import("@/tests/helpers/dom");
    const { spyOn } = await import("bun:test");
    const { default: service } = await import("@/utils/requests/service");
    const dom = await installDom();
    const get = spyOn(service, "get").mockResolvedValue({ items: [], total: 0 });
    const previous = i18n.language;
    try {
      const view = await dom.mount(
        <MemoryRouter initialEntries={["/assets?tab=library"]}>
          <AssetsPage />
        </MemoryRouter>,
      );
      try {
        expect(view.container.textContent).toContain("批量备案");
        await dom.act(async () => {
          await i18n.changeLanguage("en-US");
        });
        expect(view.container.textContent).toContain("Batch filing");
      } finally {
        await view.unmount();
      }
    } finally {
      await i18n.changeLanguage(previous);
      get.mockRestore();
      dom.restore();
    }
  });

  test("标题上方的留白收紧：桌面端 20px，不再是 40px", () => {
    expect(html).toContain("md:pt-5");
    expect(html).not.toContain("md:pt-10");
  });

  test("范围页签用大一档的 track 外观", () => {
    expect(html).toContain('aria-label="资产范围"');
    expect(html).toContain("h-8!");
    expect(html).toContain("text-[14px]");
  });
});

describe("真人库页签", () => {
  async function mountPage(entry: string, response: unknown) {
    const { installDom } = await import("@/tests/helpers/dom");
    const { spyOn } = await import("bun:test");
    const { default: service } = await import("@/utils/requests/service");
    const dom = await installDom();
    const get = spyOn(service, "get").mockImplementation(async (url) =>
      url === "/virtual-humans" ? (response as never) : ([] as never),
    );
    const view = await dom.mount(
      <MemoryRouter initialEntries={[entry]}>
        <AssetsPage />
      </MemoryRouter>,
    );
    const tabs = () =>
      [...view.container.querySelectorAll('[aria-label="资产范围"] button')].map((item) =>
        item.textContent?.trim(),
      );
    return {
      tabs,
      cleanup: async () => {
        await view.unmount();
        get.mockRestore();
        dom.restore();
      },
    };
  }

  test("管理员没配置虚拟人像库时不显示，旧链接回到生成历史", async () => {
    const page = await mountPage("/assets?tab=humans", {
      items: [],
      filing_ready: false,
      filing_channels: [],
    });
    try {
      expect(page.tabs()).toEqual(["生成历史", "个人资产库", "音色库"]);
    } finally {
      await page.cleanup();
    }
  });

  test("配置好后照常显示", async () => {
    const page = await mountPage("/assets", {
      items: [],
      filing_ready: true,
      filing_channels: [{ key: "ark", site: "cn-beijing" }],
    });
    try {
      expect(page.tabs()).toEqual(["生成历史", "个人资产库", "音色库", "真人库"]);
    } finally {
      await page.cleanup();
    }
  });
});

test("生成历史为空时能带着所选类型去创作，保留已有草稿和参考", async () => {
  const { installDom } = await import("@/tests/helpers/dom");
  const { spyOn } = await import("bun:test");
  const { default: service } = await import("@/utils/requests/service");
  const { useComposerStore } = await import("@/store/composer");
  const { Routes, Route } = await import("react-router");
  const dom = await installDom();
  const get = spyOn(service, "get").mockResolvedValue({ items: [], next_cursor: null });
  const original = useComposerStore.getState();
  useComposerStore.setState({ mode: "image", text: "留住这一帧" });
  const page = await dom.mount(
    <MemoryRouter initialEntries={["/assets"]}>
      <Routes>
        <Route path="/assets" element={<AssetsPage />} />
        <Route path="/" element={<div>创作台</div>} />
      </Routes>
    </MemoryRouter>,
  );
  try {
    const button = (label: string) =>
      [...page.container.querySelectorAll("button,a")].find(
        (el) => el.textContent?.trim() === label,
      );
    await dom.click(button("视频"));
    const mark = page.container.querySelector('[data-slot="empty-mark"] img');
    expect(mark?.getAttribute("src")).toBe("/miiqo.png");
    expect(button("去创作")).toBeDefined();
    await dom.click(button("去创作"));
    expect(page.container.textContent).toBe("创作台");
    const next = useComposerStore.getState();
    expect(next.mode).toBe("video");
    expect(next.text).toBe("留住这一帧");
    expect(next.refs).toBe(original.refs);
  } finally {
    await page.unmount();
    get.mockRestore();
    useComposerStore.setState(original, true);
    dom.restore();
  }
});

test("窄屏英文资产页能看见每个入口，简短名称保留完整读屏标签", async () => {
  const { installStaticMotionDom } = await import("@/tests/helpers/dom");
  const { spyOn } = await import("bun:test");
  const { default: service } = await import("@/utils/requests/service");
  const dom = await installStaticMotionDom();
  Object.defineProperty(dom.win, "scrollTo", { value: () => {} });
  const get = spyOn(service, "get").mockImplementation(async (url) =>
    url === "/virtual-humans"
      ? { items: [], filing_ready: false, filing_channels: [] }
      : { items: [], total: 0 },
  );
  const old = i18n.language;
  await i18n.changeLanguage("en-US");
  const page = await dom.mount(
    <MemoryRouter initialEntries={["/assets?tab=library"]}>
      <AssetsPage />
    </MemoryRouter>,
  );
  try {
    const tabs = [...page.container.querySelectorAll('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent)).toEqual(["History", "Library", "Voices"]);
    expect(tabs.map((tab) => tab.getAttribute("aria-label"))).toEqual([
      "Generation history",
      "Personal asset library",
      "Voice library",
    ]);
    const input = page.container.querySelector('[aria-label="Search asset names"]');
    expect(input).not.toBeNull();
    expect(
      page.container.querySelector('[data-slot="asset-search"]')?.parentElement?.className,
    ).toContain("max-sm:contents");
    await dom.click(tabs[2]);
    expect(page.container.querySelector('[aria-label="Search voices"]')).not.toBeNull();
  } finally {
    await page.unmount();
    get.mockRestore();
    await i18n.changeLanguage(old);
    dom.restore();
  }
});

test("窄屏人像库保留筛选数量，按状态过滤并在无结果时返回全部", async () => {
  const { installStaticMotionDom } = await import("@/tests/helpers/dom");
  const { spyOn } = await import("bun:test");
  const { default: service } = await import("@/utils/requests/service");
  const dom = await installStaticMotionDom();
  const saved = i18n.language;
  await i18n.changeLanguage("en-US");
  const get = spyOn(service, "get").mockResolvedValue({
    items: [{ id: "demo", name: "Iris", images: [], status: "active" }],
    filing_ready: true,
    filing_channels: [{ key: "example", site: "test" }],
  });
  const page = await dom.mount(
    <MemoryRouter initialEntries={["/assets?tab=humans"]}>
      <AssetsPage />
    </MemoryRouter>,
  );
  try {
    const filters = [
      ...page.container.querySelectorAll('[aria-label="Filter by status"] [role="tab"]'),
    ];
    expect(filters).toHaveLength(4);
    expect(filters[1].getAttribute("aria-label")).toBe("Available 1");
    expect(filters[2].getAttribute("aria-label")).toBe("Filing in progress 0");
    expect(page.container.querySelector('[data-slot="filing-status"]')?.textContent).toBe(
      "Available",
    );
    await dom.click(filters[2]);
    expect(page.container.textContent).toContain("No matching people");
    const clear = [...page.container.querySelectorAll("button")].find(
      (b) => b.textContent === "Clear filters",
    );
    expect(clear).toBeDefined();
    await dom.click(clear);
    expect(page.container.textContent).toContain("Iris");
  } finally {
    await page.unmount();
    get.mockRestore();
    await i18n.changeLanguage(saved);
    dom.restore();
  }
});

test("目录加载失败时不误报空库，原地重试恢复文件夹", async () => {
  const { installStaticMotionDom } = await import("@/tests/helpers/dom");
  const { spyOn } = await import("bun:test");
  const { default: service } = await import("@/utils/requests/service");
  const dom = await installStaticMotionDom();
  let requests = 0;
  const get = spyOn(service, "get").mockImplementation(async (url) => {
    if (url === "/asset-folders") {
      if (!requests++) throw new Error("offline");
      return {
        items: [{ id: "1", name: "分镜", item_count: 0, created_at: "2026-12-27T12:00:00Z" }],
      };
    }
    return { items: [], total: 0 };
  });
  const page = await dom.mount(
    <MemoryRouter initialEntries={["/assets?tab=library"]}>
      <AssetsPage />
    </MemoryRouter>,
  );
  try {
    const alert = page.container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("文件夹加载失败");
    expect(page.container.textContent).not.toContain("还没有资产");
    await dom.click(alert?.querySelector("button"));
    expect(requests).toBe(2);
    expect(page.container.textContent).toContain("分镜");
    expect(page.container.querySelector('[role="alert"]')).toBeNull();
  } finally {
    await page.unmount();
    get.mockRestore();
    dom.restore();
  }
});

test("有可用渠道也有失败渠道的人物同时出现在可用和需处理筛选", async () => {
  const { installStaticMotionDom } = await import("@/tests/helpers/dom");
  const { spyOn } = await import("bun:test");
  const { default: service } = await import("@/utils/requests/service");
  const dom = await installStaticMotionDom();
  const get = spyOn(service, "get").mockResolvedValue({
    filing_ready: true,
    filing_channels: [{ key: "a", site: "cn-beijing" }],
    items: [
      {
        id: "p",
        name: "Iris",
        status: "active",
        images: [
          {
            id: "i",
            status: "active",
            filings: [
              { status: "active", channel: "a" },
              { status: "failed", channel: "b" },
            ],
          },
        ],
      },
    ],
  });
  const page = await dom.mount(
    <MemoryRouter initialEntries={["/assets?tab=humans"]}>
      <AssetsPage />
    </MemoryRouter>,
  );
  try {
    const tabs = page.container.querySelectorAll('[role="tablist"]')[1]!.querySelectorAll("button");
    expect(tabs[1]?.getAttribute("aria-label")).toContain("1");
    expect(tabs[3]?.getAttribute("aria-label")).toContain("1");
    await dom.click(tabs[3]);
    expect(page.container.textContent).toContain("Iris");
  } finally {
    await page.unmount();
    get.mockRestore();
    dom.restore();
  }
});
