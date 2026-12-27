import { expect, mock, test } from "bun:test";

import { installDom } from "@/tests/helpers/dom";
import type { PreviewItem } from "@/utils/canvas/preview-items";

const images: PreviewItem[] = Array.from({ length: 7 }, (_, i) => ({
  id: String(i + 1),
  label: "镜头 " + (i + 1),
  mediaType: i === 0 ? "video" : "image",
  src: i === 0 ? "/first.mp4" : "/shot-" + i + ".webp",
}));

test("镜头带只挂载当前页，翻页、收起和回到全图都不会触发额外的定位", async () => {
  const dom = await installDom();
  const { ShotStrip } = await import("@/components/canvas-workbench/shot-strip");
  const { TooltipProvider } = await import("@/components/ui/tooltip");
  const locate = mock((_id: string) => true);
  const fit = mock(() => undefined);
  const view = await dom.mount(
    <TooltipProvider>
      <ShotStrip items={images} width={1200} onLocate={locate} onFit={fit} />
    </TooltipProvider>,
  );
  try {
    const button = (label: string) => view.container.querySelector(`button[aria-label="${label}"]`);
    const frames = () => view.container.querySelectorAll("button[data-shot]");
    expect(frames()).toHaveLength(5);
    expect(view.container.querySelector("video")).toBeNull();
    await dom.click(frames()[0]);
    expect(locate.mock.calls).toEqual([["1"]]);
    expect(frames()[0]?.getAttribute("aria-current")).toBe("true");
    await dom.click(button("下一组镜头"));
    expect(frames()).toHaveLength(2);
    await dom.click(frames()[1]);
    expect(locate.mock.calls.at(-1)).toEqual(["7"]);
    await dom.click(button("适应画布"));
    expect(fit).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector('[aria-current="true"]')).toBeNull();
    await dom.click(button("镜头带"));
    expect(frames()).toHaveLength(0);
    await dom.click(button("镜头带"));
    expect(frames()).toHaveLength(2);
    expect(locate).toHaveBeenCalledTimes(2);
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("画面对比只纳入图片，可更换左右画面，拖动只调整对比位置", async () => {
  const dom = await installDom();
  dom.win.Element.prototype.getAnimations = () => [];
  const { ShotStrip } = await import("@/components/canvas-workbench/shot-strip");
  const { TooltipProvider } = await import("@/components/ui/tooltip");
  const locate = mock((_id: string) => true);
  const view = await dom.mount(
    <TooltipProvider>
      <ShotStrip items={images} width={1200} onLocate={locate} onFit={() => {}} />
    </TooltipProvider>,
  );
  try {
    await dom.click(view.container.querySelector('[data-shot="3"]'));
    await dom.click(view.container.querySelector('[aria-label="画面对比"]'));
    const panel = document.querySelector('[role="dialog"]')!;
    const [left, right] = panel.querySelectorAll('[role="combobox"]');
    expect(left?.textContent).toContain("镜头 3");
    expect(right?.textContent).toContain("镜头 2");
    expect(panel.querySelector("select")).toBeNull();
    await dom.click(right);
    const list = document.getElementById(right!.getAttribute("aria-controls")!);
    const options = [...list!.querySelectorAll('[role="option"]')];
    expect(options).toHaveLength(6);
    expect(options.some((entry) => entry.textContent === "镜头 1")).toBe(false);
    await dom.act(() => {
      options.at(-1)?.dispatchEvent(new dom.win.PointerEvent("pointerdown", { bubbles: true }));
    });
    await dom.click(options.at(-1));
    expect(right?.textContent).toContain("镜头 7");
    expect(panel.querySelector('img[src="/shot-6.webp"]')).not.toBeNull();
    await dom.type(panel.querySelector("input[type=range]"), "74");
    expect(panel.querySelector<HTMLElement>('[data-slot="wipe"]')?.style.clipPath).toContain("26%");
    await dom.click(panel.querySelector('[data-slot="dialog-close"]'));
    expect(locate.mock.calls).toEqual([["3"]]);
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("窄画布默认收起，展开后可定位，删除最后一页后回到有效页", async () => {
  const dom = await installDom();
  const { ShotStrip } = await import("@/components/canvas-workbench/shot-strip");
  const { TooltipProvider } = await import("@/components/ui/tooltip");
  const root = dom.createRoot(document.body.appendChild(document.createElement("div")));
  const locate = mock((_id: string) => true);
  const render = (items: PreviewItem[]) =>
    dom.act(async () => {
      root.render(
        <TooltipProvider>
          <ShotStrip items={items} width={390} onLocate={locate} onFit={() => {}} />
        </TooltipProvider>,
      );
    });
  try {
    await render(images);
    expect(document.querySelector("[data-shot]")).toBeNull();
    await dom.click(document.querySelector('[aria-label="镜头带"]'));
    await dom.click(document.querySelector('[aria-label="下一组镜头"]'));
    await render(images.slice(0, 1));
    await dom.click(document.querySelector("[data-shot]"));
    expect(locate.mock.calls).toEqual([["1"]]);
    await render([]);
    expect(document.querySelector('[aria-label="镜头带"]')).toBeNull();
  } finally {
    await dom.act(async () => root.unmount());
    dom.restore();
  }
});
