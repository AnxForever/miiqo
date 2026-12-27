import { expect, test } from "bun:test";
import { installDom } from "@/tests/helpers/dom";
import { WritingLight } from "@/components/miiqo/writing-light";

test("中文组词结束再回应，连续输入保留光标和正文，失焦即收起", async () => {
  const dom = await installDom();
  const view = await dom.mount(
    <div>
      <WritingLight />
      <textarea defaultValue="潮水" />
    </div>,
  );
  try {
    const input = view.container.querySelector("textarea")!;
    const light = view.container.querySelector('[data-slot="writing-light"]')!;
    input.focus();
    input.setSelectionRange(1, 1);
    const composing = new dom.win.InputEvent("input", { bubbles: true, isComposing: true });
    input.dispatchEvent(composing);
    expect(light.hasAttribute("data-writing")).toBe(false);
    input.dispatchEvent(
      new dom.win.CompositionEvent("compositionend", { bubbles: true, data: "光" }),
    );
    expect(light.hasAttribute("data-writing")).toBe(true);
    input.dispatchEvent(new dom.win.InputEvent("input", { bubbles: true }));
    expect(input.selectionStart).toBe(1);
    expect(input.value).toBe("潮水");
    input.blur();
    expect(light.hasAttribute("data-writing")).toBe(false);
  } finally {
    await view.unmount();
    dom.restore();
  }
});
