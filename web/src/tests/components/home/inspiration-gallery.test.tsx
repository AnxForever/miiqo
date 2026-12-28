import { expect, test } from "bun:test";
import { installDom } from "@/tests/helpers/dom";

test("灵感图进入预加载区域才下载，离开后保留，卸载时解除观察", async () => {
  const dom = await installDom();
  const callbacks = new Map<Element, (near: boolean) => void>();
  const original = globalThis.IntersectionObserver;
  /** Motion 用 instanceof EventTarget 辨认节点，必须和 jsdom 的元素来自同一个窗口。 */
  const eventTarget = globalThis.EventTarget;
  globalThis.EventTarget = dom.win.EventTarget;
  class Observer {
    nodes = new Set<Element>();
    constructor(private notify: IntersectionObserverCallback) {}
    observe(node: Element) {
      this.nodes.add(node);
      callbacks.set(node, (near) =>
        this.notify(
          [{ target: node, isIntersecting: near } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver,
        ),
      );
    }
    unobserve(node: Element) {
      this.nodes.delete(node);
      callbacks.delete(node);
    }
    disconnect() {
      for (const node of this.nodes) this.unobserve(node);
    }
  }
  globalThis.IntersectionObserver = dom.win.IntersectionObserver =
    Observer as unknown as typeof IntersectionObserver;
  let unmount: (() => Promise<void>) | undefined;
  try {
    const { InspirationGallery } = await import("@/components/home/inspiration-gallery");
    const view = await dom.mount(<InspirationGallery showcase={null} />);
    unmount = view.unmount;
    const cards = view.container.querySelectorAll(".mq-idea-card");
    expect(cards.length).toBeGreaterThan(1);
    const first = cards[0].querySelector("img")!;
    expect(first.getAttribute("width")).toBeTruthy();
    expect(first.getAttribute("height")).toBeTruthy();
    expect(first.getAttribute("src")).toBeNull();
    const notify = callbacks.get(first)!;
    await dom.act(async () => notify(false));
    expect(first.getAttribute("src")).toBeNull();
    await dom.act(async () => notify(true));
    expect(first.getAttribute("src")).toEndWith(".webp");
    expect(cards[1].querySelector("img")?.getAttribute("src")).toBeNull();
    expect(callbacks.has(first)).toBe(false);
    await unmount();
    unmount = undefined;
    expect(callbacks.size).toBe(0);
  } finally {
    await unmount?.();
    globalThis.EventTarget = eventTarget;
    if (original) globalThis.IntersectionObserver = original;
    else Reflect.deleteProperty(globalThis, "IntersectionObserver");
    dom.restore();
  }
});

test("不支持视口观察时沿用浏览器原生懒加载", async () => {
  const dom = await installDom();
  const { InspirationGallery } = await import("@/components/home/inspiration-gallery");
  const view = await dom.mount(<InspirationGallery showcase={null} />);
  try {
    const image = view.container.querySelector(".mq-idea-card img");
    expect(image?.getAttribute("src")).toEndWith(".webp");
    expect(image?.getAttribute("loading")).toBe("lazy");
  } finally {
    await view.unmount();
    dom.restore();
  }
});
