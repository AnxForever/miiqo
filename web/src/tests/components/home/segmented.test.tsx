import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { Segmented } from "@/components/home/segmented";

const options = [
  { value: "a", label: "生成历史" },
  { value: "b", label: "音色库" },
];

const render = (size?: "sm" | "md") =>
  renderToStaticMarkup(
    <Segmented variant="track" size={size} value="a" onChange={() => {}} options={options} />,
  );

describe("分段控件 track 外观", () => {
  test("默认档不变（个人中心在用）：按钮 h-7、字 13px", () => {
    const html = render();
    expect(html).toContain("h-7!");
    expect(html).toContain("text-[13px]");
    expect(html).not.toContain("h-8!");
  });

  test("md 档比默认大一点：按钮 h-8、字 14px、左右留白 16px，轨道内边距不变", () => {
    const html = render("md");
    expect(html).toContain("h-8!");
    expect(html).toContain("text-[14px]");
    expect(html).toContain("px-4");
    expect(html).toContain("p-[3px]");
    expect(html).not.toContain("h-7!");
  });
});

test("方向键切换到可用标签，跳过暂未启用的选项并循环，首尾快捷键同步焦点", async () => {
  const { installStaticMotionDom } = await import("@/tests/helpers/dom");
  const { useState } = await import("react");
  const { TooltipProvider } = await import("@/components/ui/tooltip");
  const dom = await installStaticMotionDom();
  function Tabs() {
    const [value, setValue] = useState("a");
    return (
      <TooltipProvider>
        <Segmented
          value={value}
          options={[options[0], { value: "x", label: "制作中", soon: true }, options[1]]}
          onChange={setValue}
        />
      </TooltipProvider>
    );
  }
  const view = await dom.mount(<Tabs />);
  try {
    const tabs = [...view.container.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    tabs[0].focus();
    const key = async (key: string, expected: number) => {
      await dom.act(() => {
        document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key }));
      });
      expect(document.activeElement).toBe(tabs[expected]);
      expect(tabs[expected].getAttribute("aria-selected")).toBe("true");
      expect(tabs.filter((tab) => tab.tabIndex === 0)).toHaveLength(1);
    };
    await key("ArrowRight", 2);
    await key("ArrowRight", 0);
    await key("ArrowLeft", 2);
    await key("Home", 0);
    await key("End", 2);
  } finally {
    await view.unmount();
    dom.restore();
  }
});
