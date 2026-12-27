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

test("画布编辑框和放大编辑共用输入光迹，英文发送提示随界面语言更新", async () => {
  const dom = await installDom();
  const { NodePromptInput } = await import("@/components/canvas/node-prompt-input");
  const i18n = (await import("i18next")).default;
  const view = await dom.mount(
    <NodePromptInput
      value="雨后"
      onValueChange={() => {}}
      models={[{ id: "test", label: "Miiqo", credits: 4 }]}
      modelId="test"
      onModelChange={() => {}}
      onSubmit={() => {}}
    />,
  );
  try {
    const input = view.container.querySelector<HTMLElement>('[role="textbox"]')!;
    const light = view.container.querySelector('[data-slot="writing-light"]');
    input.dispatchEvent(new dom.win.InputEvent("input", { bubbles: true, isComposing: true }));
    expect(light?.hasAttribute("data-writing")).toBe(false);
    input.dispatchEvent(
      new dom.win.CompositionEvent("compositionend", { bubbles: true, data: "光" }),
    );
    expect(light?.hasAttribute("data-writing")).toBe(true);
    await dom.click(view.container.querySelector('[aria-label="放大编辑提示词"]'));
    expect(document.querySelector('[role="dialog"] [data-slot="writing-light"]')).not.toBeNull();
    await dom.act(async () => {
      await i18n.changeLanguage("en-US");
    });
    await dom.flush();
    expect(
      document.querySelector('[role="dialog"] [role="textbox"]')?.getAttribute("aria-label"),
    ).toBe("Prompt");
    expect(view.container.querySelector('[aria-label="Select model"]')).not.toBeNull();
    expect(
      [...view.container.querySelectorAll("[title]")].some((el) =>
        el.getAttribute("title")?.includes("胡萝卜"),
      ),
    ).toBe(false);
  } finally {
    await view.unmount();
    await dom.flush();
    await i18n.changeLanguage("zh-CN");
    dom.restore();
  }
});
