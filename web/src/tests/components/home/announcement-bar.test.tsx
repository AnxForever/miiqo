import { expect, test, mock } from "bun:test";
import { installStaticMotionDom } from "@/tests/helpers/dom";
import { AnnouncementBar } from "@/components/home/announcement-bar";

test("后台实时改标题时重新测量公告，移除后清理动画，触屏可以暂停和继续", async () => {
  const dom = await installStaticMotionDom();
  const { useState } = await import("react");
  const animation = {
    pause: mock(() => {}),
    play: mock(() => {}),
    cancel: mock(() => {}),
    playState: "paused",
  };
  const animate = mock(() => animation);
  const proto = dom.win.HTMLElement.prototype;
  Object.defineProperty(proto, "animate", { value: animate, configurable: true });
  Object.defineProperty(proto, "scrollWidth", {
    get() {
      return this.textContent.length * 24;
    },
    configurable: true,
  });
  function Panel() {
    const [title, setTitle] = useState("短公告");
    return (
      <>
        <button
          type="button"
          id="change"
          onClick={() => setTitle("这是一个很长的标题，应该能在所有设备上看到完整的信息。")}
        >
          切换
        </button>
        <AnnouncementBar items={[{ id: 2, title, endsAt: null, version: 0 }]} onClose={() => {}} />
      </>
    );
  }
  const page = await dom.mount(<Panel />);
  try {
    await dom.click(page.container.querySelector("#change"));
    expect(page.container.querySelector(".announcement-row")?.getAttribute("data-over")).toBe(
      "scroll",
    );
    const pause = page.container.querySelector('[aria-label="暂停公告"]');
    expect(pause).not.toBeNull();
    await dom.click(pause);
    expect(animation.pause).toHaveBeenCalled();
    expect(page.container.querySelector('[aria-label="继续播放公告"]')).not.toBeNull();
  } finally {
    await page.unmount();
    dom.restore();
  }
  expect(animation.cancel).toHaveBeenCalled();
});
