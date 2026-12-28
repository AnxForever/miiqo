import { expect, spyOn, test } from "bun:test";
import { MemoryRouter } from "react-router";
import { installStaticMotionDom } from "@/tests/helpers/dom";
import { defaultCapabilities } from "@/utils/admin/model-template";
import { useMarketingComposerStore } from "@/store/marketing-composer";
import { useModelsStore } from "@/store/models";
import { useCreditsStore } from "@/store/credits";
import service from "@/utils/requests/service";
import { project } from "./fixtures";

test("营销页切换草稿立即撤下旧价，报价失败可重试，报价就绪才允许提交", async () => {
  const dom = await installStaticMotionDom();
  const { MarketingComposer } = await import("@/components/marketing/marketing-composer");
  const saved = useMarketingComposerStore.getState();
  const models = useModelsStore.getState();
  const balance = useCreditsStore.getState();
  useCreditsStore.setState({ credits: { balance: 100, available: 100, frozen: 0 } });
  const entry = (kind: string) => ({
    status: "ready" as const,
    loadedAt: Date.now(),
    models: [
      {
        key: kind,
        label: kind,
        kind,
        capabilities: defaultCapabilities(kind),
        pricing: { billing: "per_call" as const, unit: 3 },
      },
    ],
  });
  useModelsStore.setState({ byKind: { video: entry("video"), agent: entry("agent") } });
  const get = spyOn(service, "get").mockResolvedValue({ platforms: [], angles: [] });
  const post = spyOn(service, "post")
    .mockResolvedValueOnce({ credits: 5, steps: [] })
    .mockRejectedValueOnce(new Error("unavailable"))
    .mockResolvedValueOnce({ credits: 8, steps: [] });
  const view = await dom.mount(
    <MemoryRouter>
      <MarketingComposer project={project} />
    </MemoryRouter>,
  );
  const toolbar = view.container.querySelector('[data-slot="marketing-submit"]')!;
  const send = toolbar.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const waitFor = async (text: string) => {
    const deadline = Date.now() + 3000;
    while (!toolbar.textContent?.includes(text) && Date.now() < deadline) await dom.flush(25);
    expect(toolbar.textContent).toContain(text);
  };
  try {
    await waitFor("5");
    expect(send.disabled).toBe(false);
    await dom.type(view.container.querySelector("textarea"), "雨后的街头");
    expect(toolbar.textContent).not.toContain("5");
    expect(send.disabled).toBe(true);
    await waitFor("重新估价");
    expect(send.disabled).toBe(true);
    await dom.click(toolbar.querySelector('button[type="button"]'));
    await waitFor("8");
    expect(send.disabled).toBe(false);
    expect(post.mock.calls.map(([url]) => url)).toEqual(Array(3).fill("/marketing/quote"));
  } finally {
    await view.unmount();
    get.mockRestore();
    post.mockRestore();
    useCreditsStore.setState(balance, true);
    useModelsStore.setState(models, true);
    useMarketingComposerStore.setState(saved, true);
    dom.restore();
  }
});
