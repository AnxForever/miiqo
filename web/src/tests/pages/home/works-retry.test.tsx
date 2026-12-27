import { expect, test, spyOn } from "bun:test";
import { MemoryRouter } from "react-router";
import { installDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";
import CanvasList from "@/pages/home/canvas-list";

for (const scope of ["all", "drama", "marketing"]) {
  test("作品分页中断保留已加载的内容，原页重试 " + scope, async () => {
    const dom = await installDom();
    const route = scope === "marketing" ? "/marketing-projects" : "/dramas";
    const pages: number[] = [];
    const get = spyOn(service, "get").mockImplementation(async (url, query) => {
      if (url !== route) return { items: [], list: [], total: 0 } as never;
      const page = (query as { page: number }).page;
      pages.push(page);
      if (pages.length === 2) throw new Error("offline");
      const item = {
        id: String(page),
        title: page === 1 ? "金色街角" : "下一场戏",
        updated_at: "2026-12-20T08:30:00Z",
        status: "ready",
        episode_count: 2,
        locked_count: 1,
        script_counts: { done: 1 },
        bars: [],
      };
      return { list: [item], total: 2, page_size: 1, page } as never;
    });
    const view = await dom.mount(
      <MemoryRouter initialEntries={["/canvases?scope=" + scope]}>
        <CanvasList />
      </MemoryRouter>,
    );
    const button = (label: string) =>
      [...view.container.querySelectorAll("button")].find((b) => b.textContent?.includes(label));
    try {
      expect(view.container.textContent).toContain("金色街角");
      await dom.click(button("加载更多"));
      expect(view.container.textContent).toContain("金色街角");
      expect(button("重试")).toBeDefined();
      await dom.click(button("重试"));
      expect(pages).toEqual([1, 2, 2]);
      expect(view.container.textContent).toContain("金色街角");
      expect(view.container.textContent).toContain("下一场戏");
      expect(button("重试")).toBeUndefined();
    } finally {
      await view.unmount();
      get.mockRestore();
      dom.restore();
    }
  });
}
