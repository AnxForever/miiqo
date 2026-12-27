import { test, expect } from "bun:test";
import { installDom } from "@/tests/helpers/dom";
import { useMarketingComposerStore } from "@/store/marketing-composer";
import { ProductSamples } from "@/components/miiqo/studio-samples";

test("两种开场只追加镜头写法，已有商品、模特、参数与描述保留", async () => {
  const dom = await installDom();
  const original = useMarketingComposerStore.getState();
  const product = { id: "p1", assetId: "7", name: "cup.png", status: "done" as const };
  useMarketingComposerStore.setState({
    products: [product],
    model: { ...product, id: "model" },
    draft: { ...original.draft, description: "陶瓷杯，保留蓝色花纹" },
  });
  function Example() {
    const draft = useMarketingComposerStore((s) => s.draft);
    return (
      <ProductSamples
        draft={draft.description}
        limit={1000}
        disabled={false}
        onApply={(description) => useMarketingComposerStore.getState().setDraft({ description })}
      />
    );
  }
  const page = await dom.mount(<Example />);
  try {
    const choices = page.container.querySelectorAll("button");
    expect(choices.length).toBe(2);
    await dom.click(choices[0]);
    expect(choices[0].disabled).toBe(true);
    const one = useMarketingComposerStore.getState().draft.description;
    expect(one.startsWith("陶瓷杯，保留蓝色花纹")).toBe(true);
    expect(one).toContain("侧光");
    await dom.click(choices[1]);
    const current = useMarketingComposerStore.getState();
    expect(current.draft.description).toContain("人物");
    expect(current.products).toEqual([product]);
    expect(current.model?.id).toBe("model");
    expect(current.draft.duration).toBe(original.draft.duration);
    await dom.act(() =>
      useMarketingComposerStore.getState().setDraft({ description: "a".repeat(1000) }),
    );
    expect(choices[0].disabled).toBe(true);
    expect(choices[1].disabled).toBe(true);
  } finally {
    await page.unmount();
    useMarketingComposerStore.setState(original, true);
    dom.restore();
  }
});
