import { expect, mock, test } from "bun:test";
import { installDom } from "@/tests/helpers/dom";

test("分组选择器能区分空值、普通选项、禁用项，并使用独立的箭头", async () => {
  const dom = await installDom();
  dom.win.Element.prototype.getAnimations = () => [];
  const { OptionSelect } = await import("@/components/option-select");
  const pick = mock((_value: string) => {});
  const view = await dom.mount(
    <OptionSelect
      value="__empty__"
      onValueChange={pick}
      aria-label="选择机位"
      options={[
        { value: "", label: "默认" },
        { value: "__empty__", label: "全景", group: "机位" },
        { value: "23", label: "特写", disabled: true, group: "机位" },
      ]}
    />,
  );
  try {
    const trigger = view.container.querySelector('[role="combobox"]');
    expect(trigger?.textContent).toBe("全景");
    expect(trigger?.querySelectorAll(":scope > svg")).toHaveLength(1);
    await dom.click(trigger);
    expect(document.querySelector('[role="group"]')?.textContent).toContain("机位");
    const options = document.querySelectorAll('[role="listbox"] [role="option"]');
    expect(options[2]?.getAttribute("aria-disabled")).toBe("true");
    await dom.act(() => {
      options[0]?.dispatchEvent(new dom.win.PointerEvent("pointerdown", { bubbles: true }));
    });
    await dom.click(options[0]);
    expect(pick.mock.calls).toEqual([[""]]);
  } finally {
    await view.unmount();
    dom.restore();
  }
});
