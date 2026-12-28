import { expect, spyOn, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

import type { ModelInfo } from "@/api/model/type";
import { Composer } from "@/components/home/composer";
import { useComposerStore } from "@/store/composer";
import { useComposerModelsStore } from "@/store/models";
import { installStaticMotionDom } from "@/tests/helpers/dom";
import { defaultCapabilities } from "@/utils/admin/model-template";
import service from "@/utils/requests/service";

test.each(["image", "video"] as const)(
  "首页 %s 清单未返回前保留工具和报价位置，允许编辑，返回后沿用原输入框和提示",
  async (mode) => {
    const dom = await installStaticMotionDom();
    const draft = useComposerStore.getState();
    const models = useComposerModelsStore.getState();
    const gate = Promise.withResolvers<ModelInfo[]>();
    const get = spyOn(service, "get").mockImplementation(() => gate.promise);
    const post = spyOn(service, "post").mockResolvedValue({});
    useComposerStore.setState({ mode, text: "", refs: [], modelByMode: {} });
    useComposerModelsStore.setState({ byKind: {} });
    let unmount: (() => Promise<void>) | undefined;
    try {
      const view = await dom.mount(
        <MemoryRouter>
          <Composer guest />
        </MemoryRouter>,
      );
      unmount = view.unmount;
      const field = (selector: string) => view.container.querySelector(selector);
      const prompt = field("textarea") as HTMLTextAreaElement;
      const before = prompt.placeholder;
      expect(before).toBe(
        mode === "image" ? "描述你想生成的画面，或添加参考图…" : "描述镜头和动作，或添加参考素材…",
      );
      expect(field(".mq-models [role=status] .sr-only")?.textContent).toBe("加载模型…");
      expect(!!field(".mq-params[aria-hidden=true]")).toBe(true);
      expect(!!field(".mq-actions .mq-pending-cost[aria-hidden=true]")).toBe(true);
      expect(!!field('[data-slot="composer-cost"]')).toBe(false);
      expect(field(".mq-upload")).toHaveProperty("disabled", true);
      await dom.type(prompt, "雨后的城市");
      expect(field('button[type="submit"]')).toHaveProperty("disabled", true);
      await dom.act(() => prompt.form?.requestSubmit());
      expect(post).not.toHaveBeenCalled();
      await dom.act(async () =>
        gate.resolve([
          {
            key: mode === "image" ? "gpt-image-2.6" : "muse-video",
            label: mode === "image" ? "GPT Image 2.6" : "Muse Video 2",
            kind: mode,
            capabilities: defaultCapabilities(mode),
            pricing: { billing: "per_call", unit: 2 },
          },
        ]),
      );
      expect(field("textarea") === prompt).toBe(true);
      expect(prompt.value).toBe("雨后的城市");
      expect(prompt.placeholder).toBe(before);
      expect(!!field(".mq-models [role=status]")).toBe(false);
      expect(field('[data-control="model"]')?.textContent).toContain(
        mode === "image" ? "GPT Image 2.6" : "Muse Video 2",
      );
      expect(field('[data-slot="composer-cost"]')?.textContent).toBe("2");
      expect(field('button[type="submit"]')).toHaveProperty("disabled", true);
      expect(get.mock.calls.map(([path]) => path)).toEqual(["/preview-models"]);
    } finally {
      gate.resolve([]);
      await unmount?.();
      get.mockRestore();
      post.mockRestore();
      useComposerStore.setState(draft, true);
      useComposerModelsStore.setState(models, true);
      dom.restore();
    }
  },
);

test("首帧只在首页显示占位，对话底栏仍保留原有加载提示", () => {
  const render = (placement: "page" | "dock") =>
    renderToStaticMarkup(
      <MemoryRouter>
        <Composer placement={placement} guest />
      </MemoryRouter>,
    );
  const page = render("page");
  expect(page).toContain("mq-pending-cost");
  const dock = render("dock");
  expect(dock).toContain("加载模型…");
  expect(dock).not.toContain("mq-pending-cost");
});
