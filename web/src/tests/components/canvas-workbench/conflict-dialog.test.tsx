import { afterAll, afterEach, beforeAll, expect, mock, test } from "bun:test";
import { useState } from "react";
import i18n from "i18next";
import type { CanvasDetailDto, CanvasGraphDto } from "@/api/canvas/type";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";

let dom: DomEnv;
let page: Awaited<ReturnType<DomEnv["mount"]>>;
const save = mock(async () => {});
const load = mock(() => {});
const graph = (prompt: string): CanvasGraphDto => ({
  nodes: [
    {
      id: "one",
      type: "canvas",
      position: { x: 0, y: 0 },
      data: { kind: "image", label: "镜头一", prompt },
    },
  ],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
});
const latest: CanvasDetailDto = {
  id: "scene",
  title: "大海",
  version: 12,
  graph: graph("晨雾里的码头"),
  createdAt: "",
  updatedAt: "",
  description: null,
};
const getDraft = mock(() => graph("最后一班船驶入晚霞"));
const panel = () => document.querySelector<HTMLElement>('[role="alertdialog"]')!;
const button = (label: string) =>
  [...panel().querySelectorAll("button")].find((item) => item.textContent === label)!;
async function mount(initial = true) {
  const { ConflictDialog } = await import("@/components/canvas-editor/conflict-dialog");
  function Host() {
    const [open, setOpen] = useState(initial);
    return (
      <>
        <button onClick={() => setOpen((show) => !show)}>开关</button>
        <ConflictDialog
          open={open}
          latest={latest}
          getDraft={getDraft}
          onSaveAsCopy={save}
          onLoadLatest={load}
        />
      </>
    );
  }
  page = await dom.mount(<Host />);
}
beforeAll(async () => {
  dom = await installStaticMotionDom();
});
afterEach(async () => {
  await page.unmount();
  page.container.remove();
  await i18n.changeLanguage("zh-CN");
  save.mockClear();
  load.mockClear();
  getDraft.mockClear();
});
afterAll(() => dom.restore());

test("个人草稿仅在弹窗打开后比较，展示云端和自己真正不同的内容", async () => {
  await mount(false);
  expect(getDraft).not.toHaveBeenCalled();
  await dom.click(page.container.querySelector("button"));
  for (const text of ["大海", "镜头一", "晨雾里的码头", "最后一班船驶入晚霞"])
    expect(panel().textContent).toContain(text);
  await dom.act(async () => {
    await i18n.changeLanguage("en-US");
  });
  expect(panel().textContent).toContain("Save as a new canvas");
  expect(panel().textContent).toContain("My draft");
  expect(panel().textContent).not.toContain("另存为新画布");
});

test("放弃本地改动需要明确选择，取消后可以继续保留草稿", async () => {
  await mount();
  await dom.click(button("加载最新版本"));
  expect(button("确认放弃草稿")).toBeDefined();
  expect(document.activeElement === button("返回对比")).toBe(true);
  expect(load).not.toHaveBeenCalled();
  await dom.click(button("返回对比"));
  expect(button("另存为新画布")).toBeDefined();
  expect(load).not.toHaveBeenCalled();
  await dom.click(button("加载最新版本"));
  await dom.click(button("确认放弃草稿"));
  expect(load).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();
});

test("连续点击只保存一份副本，成功前不换版本；失败可在原处重试", async () => {
  const wait = Promise.withResolvers<void>();
  save.mockImplementationOnce(() => wait.promise);
  await mount();
  const make = button("另存为新画布");
  await dom.act(async () => {
    make.click();
    make.click();
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(button("加载最新版本").disabled).toBe(true);
  expect(load).not.toHaveBeenCalled();
  await dom.act(async () => {
    wait.reject(new Error("offline"));
  });
  expect(panel().querySelector('[role="alert"]')?.textContent).toContain("草稿");
  expect(panel().textContent).toContain("最后一班船驶入晚霞");
  expect(load).not.toHaveBeenCalled();
  await dom.click(button("重试另存"));
  expect(save).toHaveBeenCalledTimes(2);
  expect(load).toHaveBeenCalledTimes(1);
});

test("已离开的保存会话完成后不能清理新一轮草稿", async () => {
  const wait = Promise.withResolvers<void>();
  save.mockImplementationOnce(() => wait.promise);
  await mount();
  await dom.click(button("另存为新画布"));
  const toggle = page.container.querySelector("button");
  await dom.click(toggle);
  await dom.click(toggle);
  await dom.act(async () => {
    wait.resolve();
  });
  expect(load).not.toHaveBeenCalled();
  expect(button("另存为新画布").disabled).toBe(false);
});
