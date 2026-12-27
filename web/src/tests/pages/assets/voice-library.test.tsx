import { afterAll, afterEach, beforeAll, expect, spyOn, test, mock } from "bun:test";
import { useState } from "react";
import i18n from "i18next";
import service from "@/utils/requests/service";
import * as voices from "@/api/official-voice";
import { mapAsset } from "@/api/asset";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";

const voice = {
  id: 1,
  kind: "audio" as const,
  file_name: "Teen - Female - Willow",
  voice_gender: "female",
  voice_age: "teen",
  voice_lang: "en",
  url: "/files/willow.wav",
};
const item = mapAsset(voice);
let dom: DomEnv;
let view: Awaited<ReturnType<DomEnv["mount"]>> | undefined;
const peek = spyOn(voices, "peekOfficialVoices").mockReturnValue(null);
const get = spyOn(service, "get").mockResolvedValue({ items: [voice], total: 1 });
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
beforeAll(async () => {
  dom = await installStaticMotionDom();
  Object.defineProperty(dom.win.HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => 125,
  });
  Object.defineProperty(dom.win, "scrollTo", { value: () => {} });
});
afterEach(async () => {
  await view?.unmount();
  view?.container.remove();
  await dom.flush();
  view = undefined;
  await i18n.changeLanguage("zh-CN");
  peek.mockReset().mockReturnValue(null);
  get.mockReset().mockResolvedValue({ items: [voice], total: 1 });
});
afterAll(() => {
  peek.mockRestore();
  get.mockRestore();
  dom.restore();
});

test("首次读取音色失败，选择器能在原地重试且只处理一个刷新", async () => {
  const { OfficialPane } = await import("@/components/assets/asset-picker-panes");
  const pick = mock(() => {});
  get.mockRejectedValueOnce(new Error("offline"));
  view = await dom.mount(<OfficialPane q="" selected={[]} rules={{ limit: 1 }} onToggle={pick} />);
  expect(view.container.querySelector('[role="alert"]')).not.toBeNull();
  const retry = button("重试")!;
  await dom.act(async () => {
    retry.click();
    retry.click();
  });
  expect(get).toHaveBeenCalledTimes(2);
  expect(view.container.querySelector('[role="alert"]')).toBeNull();
  await dom.click(view.container.querySelector('[aria-label="Willow"]'));
  expect(pick).toHaveBeenCalledWith(item);
});

test("资产页刷新失败保留已缓存的音色，重试后保持搜索词", async () => {
  const { OfficialView } = await import("@/pages/assets/official-view");
  peek.mockReturnValue([item]);
  get.mockRejectedValueOnce(new Error("offline"));
  view = await dom.mount(<OfficialView />);
  expect(view.container.textContent).toContain("Willow");
  expect(view.container.querySelector('[role="alert"]')).not.toBeNull();
  const field = view.container.querySelector("input")!;
  await dom.type(field, "Will");
  await dom.click(button("重试"));
  expect(field.value).toBe("Will");
  expect(get).toHaveBeenCalledTimes(2);
  expect(view.container.querySelector('[role="alert"]')).toBeNull();
  expect(view.container.textContent).toContain("Willow");
  await dom.act(async () => {
    await i18n.changeLanguage("en-US");
  });
  expect(view.container.textContent).toContain("Girl");
  expect(get).toHaveBeenCalledTimes(2);
});

test("画布参考音色按需加载，翻到第二页，切换菜单不用重新请求", async () => {
  const { useOfficialVoices } = await import("@/components/canvas/official-voice-picker");
  const items = Array.from({ length: 100 }, (_, i) => ({
    ...voice,
    id: i + 1,
    file_name: "Voice " + i,
  }));
  get
    .mockResolvedValueOnce({ items, total: 101 })
    .mockResolvedValueOnce({ items: [{ ...voice, id: 101, file_name: "Last voice" }], total: 101 });
  function Host() {
    const menu = useOfficialVoices();
    return (
      <>
        <button onClick={menu.load}>打开</button>
        <output>{menu.items.at(-1)?.fileName}</output>
      </>
    );
  }
  view = await dom.mount(<Host />);
  expect(get).not.toHaveBeenCalled();
  await dom.act(async () => {
    button("打开")!.click();
    button("打开")!.click();
  });
  expect(get.mock.calls.map((call) => call[1]?.offset)).toEqual([0, 100]);
  expect(view.container.textContent).toContain("Last voice");
  await dom.click(button("打开"));
  expect(get).toHaveBeenCalledTimes(2);
});

test("画布音色菜单出错能重新读取，空结果和读取失败分别显示", async () => {
  const { OfficialVoicePicker } = await import("@/components/canvas/official-voice-picker");
  get.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ items: [], total: 0 });
  function Host() {
    const [chosen, setChosen] = useState("");
    return (
      <>
        <OfficialVoicePicker onPick={(v) => setChosen(v.id)} />
        <output>{chosen}</output>
      </>
    );
  }
  view = await dom.mount(<Host />);
  await dom.click(button("音色库"));
  await dom.flush();
  expect(document.body.textContent).toContain("重试");
  expect(document.body.textContent).not.toContain("暂无音色");
  await dom.click(document.querySelector('[role="menuitem"]'));
  await dom.flush();
  expect(get).toHaveBeenCalledTimes(2);
  expect(document.body.textContent).toContain("暂无音色");
});

test("首屏音色加载失败可重新获取，清除无结果筛选后回到已有卡片", async () => {
  const { OfficialView } = await import("@/pages/assets/official-view");
  get.mockRejectedValueOnce(new Error("offline"));
  view = await dom.mount(<OfficialView />);
  expect(view.container.querySelector('[role="alert"]')).not.toBeNull();
  expect(view.container.querySelector('[data-slot="asset-grid-skeleton"]')).toBeNull();
  await dom.click(button("重试"));
  expect(view.container.textContent).toContain("Willow");
  const input = view.container.querySelector("input")!;
  await dom.type(input, "XXYY");
  expect(view.container.textContent).toContain("没有找到");
  await dom.click(button("清除筛选"));
  expect(input.value).toBe("");
  expect(view.container.textContent).toContain("Willow");
  expect(get).toHaveBeenCalledTimes(2);
});

test("切换资产页用语后，打开的筛选仍能显示本地化选项", async () => {
  const { OfficialView } = await import("@/pages/assets/official-view");
  view = await dom.mount(<OfficialView />);
  await dom.click(view.container.querySelector('[aria-label="人群"]'));
  await dom.flush();
  expect(document.body.textContent).toContain("女孩");
  await dom.act(async () => {
    await i18n.changeLanguage("en-US");
  });
  expect(button("Woman")).toBeDefined();
  await dom.click(button("Woman"));
  expect(view.container.textContent).toContain("No voices in this category");
  await dom.click(button("Clear filters"));
  expect(view.container.textContent).toContain("Willow");
  expect(get).toHaveBeenCalledTimes(1);
});
