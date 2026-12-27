import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { useState } from "react";
import i18n from "i18next";
import { OpTabs } from "@/components/canvas/op-tabs";
import { ParamRow } from "@/components/canvas/video-param-panel";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";
import { defaultCapabilities } from "@/utils/admin/model-template";
import { openParams } from "@/utils/tasks/capabilities";

let dom: DomEnv;

beforeAll(async () => {
  dom = await installStaticMotionDom();
});
afterAll(() => dom.restore());

async function press(button: HTMLElement, key: string) {
  await dom.act(() => {
    button.focus();
    button.dispatchEvent(
      new dom.win.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
}

const fields = openParams(defaultCapabilities("video"));
function Settings({ change }: { change: (name: string, value: unknown) => void }) {
  const [params, setParams] = useState<Record<string, unknown>>({ count: "2" });
  return (
    <>
      {fields.map((field) => (
        <ParamRow
          key={field.name}
          field={field}
          params={params}
          onChange={(name, value) => {
            change(name, value);
            setParams((previous) => ({ ...previous, [name]: value }));
          }}
        />
      ))}
    </>
  );
}

test("画幅和生成选项共用单一 Tab 入口，方向键循环并保留提交值的类型", async () => {
  const change = mock((_name: string, _value: unknown) => {});
  const { container, unmount } = await dom.mount(<Settings change={change} />);
  try {
    const groups = [...container.querySelectorAll('[role="radiogroup"]')];
    expect(groups).toHaveLength(4);
    const radios = (index: number) => [
      ...groups[index].querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ];
    for (const group of groups) {
      const stops = group.querySelectorAll('[role="radio"][tabindex="0"]');
      expect(stops.length).toBe(1);
      expect(stops[0].getAttribute("aria-checked")).toBe("true");
    }
    await press(radios(0)[0], "ArrowLeft");
    expect(change).toHaveBeenLastCalledWith("aspect_ratio", "21:9");
    expect(document.activeElement).toBe(radios(0).at(-1)!);
    await press(radios(1)[0], "End");
    expect(change).toHaveBeenLastCalledWith("resolution", "4K");
    await press(radios(2)[0], "ArrowDown");
    expect(change).toHaveBeenLastCalledWith("generate_audio", false);
    await press(radios(3)[1], "ArrowRight");
    expect(change).toHaveBeenLastCalledWith("count", 4);
    expect(radios(3)[2].tabIndex).toBe(0);
    await press(radios(3)[2], "Home");
    expect(change).toHaveBeenLastCalledWith("count", 1);
  } finally {
    await unmount();
  }
});

test("旧模型选项失效时仍可从第一项进入，错误关联到参数，禁用项不触发修改", async () => {
  const change = mock(() => {});
  const field = fields[1];
  const { container, unmount } = await dom.mount(
    <>
      <ParamRow
        field={field}
        params={{ resolution: "removed" }}
        onChange={change}
        error="Choose another resolution"
      />
      <ParamRow field={fields[0]} params={{}} disabled onChange={change} />
    </>,
  );
  try {
    const [group, locked] = container.querySelectorAll('[role="radiogroup"]');
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(group.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Choose another resolution",
    );
    expect(group.querySelector('[aria-checked="true"]')).toBeNull();
    expect(group.querySelector("button")?.tabIndex).toBe(0);
    expect(locked.querySelector("button:enabled")).toBeNull();
    await dom.click(locked.querySelector("button"));
    expect(change).not.toHaveBeenCalled();
  } finally {
    await unmount();
  }
});

test("英文生成方式支持方向键跳过不可用项，焦点与选择同步", async () => {
  const initial = i18n.language;
  await i18n.changeLanguage("en-US");
  const change = mock((_value: string) => {});
  const { container, unmount } = await dom.mount(
    <OpTabs
      id="task"
      value="text"
      options={[
        { value: "text", label: "Text" },
        { value: "frame", label: "Frame", disabledHint: "Missing image" },
        { value: "omni", label: "References" },
      ]}
      onValueChange={change}
    />,
  );
  try {
    const group = container.querySelector("[role=tablist]")!;
    expect(group.getAttribute("aria-label")).toBe("Generation mode");
    const tabs = group.querySelectorAll<HTMLButtonElement>("[role=tab]");
    expect(tabs[0].tabIndex).toBe(0);
    expect(tabs[1].tabIndex).toBe(-1);
    await press(tabs[0], "ArrowRight");
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith("omni");
    expect(document.activeElement).toBe(tabs[2]);
  } finally {
    await unmount();
    await i18n.changeLanguage(initial);
  }
});

test("输入视频时长时可清空再输入，离开空值时恢复默认值", async () => {
  const change = mock((_name: string, _value: unknown) => {});
  const { container, unmount } = await dom.mount(<Settings change={change} />);
  try {
    const input = container.querySelector<HTMLInputElement>('input[type="number"]')!;
    await dom.act(() => {
      input.focus();
    });
    expect(input.value).toBe("5");
    await dom.type(input, "");
    expect(input.value).toBe("");
    await dom.type(input, "10");
    expect(change).toHaveBeenLastCalledWith("duration", 10);
    expect(container.querySelector<HTMLInputElement>('input[type="range"]')?.value).toBe("10");
    await dom.type(input, "");
    await dom.act(() => {
      input.blur();
    });
    expect(input.value).toBe("5");
  } finally {
    await unmount();
  }
});
