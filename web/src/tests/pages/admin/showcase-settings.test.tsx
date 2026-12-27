import { afterAll, afterEach, beforeAll, expect, spyOn, test, mock } from "bun:test";
import { useEffect, useState } from "react";
import i18n from "i18next";

import * as api from "@/api/admin/showcase";
import type {
  ShowcaseAdminItem,
  ShowcaseSettings,
  ShowcaseLibraryItem,
  ShowcaseAdminView,
} from "@/api/admin/showcase/type";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";
import { useAdminStore } from "@/store/admin";
import { useShowcaseAdmin } from "@/pages/admin/settings/showcase/use-showcase-admin";

const initial: ShowcaseSettings = {
  show_on_login: true,
  clip_seconds: 5,
  poster_only_on_save_data: false,
};
const clip = (id: number): ShowcaseAdminItem => ({
  id,
  asset_id: id + 20,
  poster_asset_id: null,
  video_url: "/example-" + id + ".mp4",
  poster_url: "/cover-" + id + ".webp",
  prompt: "镜头" + id,
  model_label: "Miiqo",
  start_sec: 0,
  enabled: true,
  width: 1280,
  height: 720,
  byte_size: 512,
  duration_ms: 8500,
  file_name: "clip.mp4",
  created_at: "2026-11-21T16:50:00Z",
});
const one = clip(1),
  two = clip(2),
  three = clip(3);
const view = { items: [one, two, three], settings: initial };
const library = (id: number): ShowcaseLibraryItem => ({ ...clip(id), owner: "晴天", added: false });
const get = spyOn(api, "getShowcaseAdmin").mockResolvedValue(view);
const put = spyOn(api, "updateShowcaseSettings").mockImplementation(async (values) => values);
const reorder = spyOn(api, "reorderShowcase").mockResolvedValue(null);
const toggle = spyOn(api, "updateShowcaseItem").mockImplementation(async (id, patch) => ({
  ...clip(id),
  ...patch,
}));
const add = spyOn(api, "createShowcaseItem").mockImplementation(async (body) =>
  clip(body.asset_id - 20),
);
const remove = spyOn(api, "deleteShowcaseItem").mockResolvedValue(null);
const list = spyOn(api, "getShowcaseLibrary").mockResolvedValue({
  items: [library(4), library(5)],
  page: 1,
  page_size: 48,
  total: 2,
});
const spies = [get, put, reorder, toggle, add, remove, list];
const previous = useAdminStore.getState();
let dom: DomEnv;
let page: Awaited<ReturnType<DomEnv["mount"]>>;
let admin: ReturnType<typeof useShowcaseAdmin>;
function Probe() {
  const state = useShowcaseAdmin();
  useEffect(() => {
    admin = state;
  });
  return null;
}
const order = () => admin.view?.items.map((item) => item.id);

beforeAll(async () => {
  dom = await installStaticMotionDom();
  dom.win.HTMLMediaElement.prototype.play = async () => {};
  dom.win.HTMLMediaElement.prototype.pause = () => {};
});
afterEach(async () => {
  await page.unmount();
  page.container.remove();
  await i18n.changeLanguage("zh-CN");
  useAdminStore.setState(previous, true);
  for (const spy of spies) spy.mockClear();
});
afterAll(() => {
  for (const spy of spies) spy.mockRestore();
  dom.restore();
});

test("播放时长连续修改只串行写入最新值，最后一次失败还原上次保存值", async () => {
  page = await dom.mount(<Probe />);
  const first = Promise.withResolvers<ShowcaseSettings>();
  const last = Promise.withResolvers<ShowcaseSettings>();
  put.mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise);
  await dom.act(async () => {
    void admin.saveSettings({ ...initial, clip_seconds: 6 });
    void admin.saveSettings({ ...initial, clip_seconds: 7 });
    void admin.saveSettings({ ...initial, clip_seconds: 8 });
  });
  expect(admin.view?.settings.clip_seconds).toBe(8);
  expect(put).toHaveBeenCalledTimes(1);
  await dom.act(async () => {
    first.resolve({ ...initial, clip_seconds: 6 });
  });
  expect(put).toHaveBeenCalledTimes(2);
  expect(put.mock.calls[1][0].clip_seconds).toBe(8);
  expect(admin.view?.settings.clip_seconds).toBe(8);
  await dom.act(async () => {
    last.reject(new Error("offline"));
  });
  expect(admin.view?.settings.clip_seconds).toBe(6);
});

test("开关连点只提交一次，旧的刷新和过期排序对象都不覆盖刚保存的开关", async () => {
  page = await dom.mount(<Probe />);
  const pending = Promise.withResolvers<ShowcaseAdminView>();
  get.mockReturnValueOnce(pending.promise);
  await dom.act(async () => {
    void admin.reload();
    void admin.toggleEnabled(one);
    void admin.toggleEnabled(one);
  });
  expect(toggle).toHaveBeenCalledTimes(1);
  await dom.act(async () => {
    pending.resolve(view);
  });
  await dom.act(async () => {
    await admin.reorder([two, one, three]);
  });
  expect(order()).toEqual([2, 1, 3]);
  expect(admin.playerItems.map((item) => item.id)).toEqual(["2", "3"]);
});

test("排序失败仅恢复顺序，保留其他编辑，连续排序以最后一次意图为准", async () => {
  page = await dom.mount(<Probe />);
  const first = Promise.withResolvers<null>();
  reorder.mockReturnValueOnce(first.promise);
  await dom.act(async () => {
    void admin.reorder([two, one, three]);
    void admin.reorder([three, two, one]);
    admin.upsert({ ...two, prompt: "新剪辑" });
  });
  expect(reorder).toHaveBeenCalledTimes(1);
  expect(order()).toEqual([3, 2, 1]);
  await dom.act(async () => {
    first.reject(new Error("offline"));
  });
  expect(reorder.mock.calls[1][0]).toEqual([3, 2, 1]);
  expect(order()).toEqual([3, 2, 1]);
  reorder.mockRejectedValueOnce(new Error("offline"));
  await dom.act(async () => {
    await admin.reorder([one, two, three]);
  });
  expect(order()).toEqual([3, 2, 1]);
  expect(admin.view?.items[1].prompt).toBe("新剪辑");
});

test("批量添加中途失败后重试，仅提交尚未成功的素材", async () => {
  page = await dom.mount(<Probe />);
  const entries = [library(4), library(5)];
  add.mockResolvedValueOnce(clip(4)).mockRejectedValueOnce(new Error("network"));
  await dom.act(async () => {
    await expect(admin.addFromLibrary(entries)).rejects.toThrow("network");
  });
  expect(order()).toEqual([1, 2, 3, 4]);
  await dom.act(async () => {
    await admin.addFromLibrary(entries);
  });
  expect(add.mock.calls.map(([body]) => body.asset_id)).toEqual([24, 25, 25]);
  expect(order()).toEqual([1, 2, 3, 4, 5]);
});

test("可用按钮排序，英文进度与操作名称随语言更新，普通管理员只读", async () => {
  useAdminStore.setState({ role: "super_admin" });
  const { default: Page } = await import("@/pages/admin/settings/showcase");
  page = await dom.mount(<Page />);
  const find = (label: string) =>
    page.container.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]');
  expect(find("上移第 1 条")?.disabled).toBe(true);
  await dom.click(find("下移第 1 条"));
  expect(reorder).toHaveBeenCalledWith([2, 1, 3]);
  await dom.act(async () => {
    await i18n.changeLanguage("en-US");
  });
  expect(find("Move clip 2 up")).not.toBeNull();
  expect(find("Clip 1 of 3")).not.toBeNull();
  await dom.act(async () => {
    useAdminStore.setState({ role: "admin" });
  });
  expect(find("Move clip 2 up")).toBeNull();
  const loginControl = page.container.querySelector<HTMLInputElement>("#showcase-on-login")!;
  expect(loginControl.disabled).toBe(true);
  await dom.click(loginControl);
  expect(put).not.toHaveBeenCalled();
});

test("编辑时连续保存只提交一次，超出实际片长的起始位置需要纠正", async () => {
  const { ShowcaseSheet } = await import("@/pages/admin/settings/showcase/showcase-sheet");
  const saved = mock(() => {});
  page = await dom.mount(<ShowcaseSheet open item={one} onClose={() => {}} onSaved={saved} />);
  const start = document.querySelector<HTMLInputElement>("#showcase-start")!;
  const submit = () =>
    start.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await dom.type(start, "8.5");
  await dom.act(async () => {
    submit();
  });
  expect(toggle).not.toHaveBeenCalled();
  expect(start.getAttribute("aria-invalid")).toBe("true");
  await dom.type(start, "2");
  await dom.act(async () => {
    submit();
    submit();
  });
  expect(toggle).toHaveBeenCalledTimes(1);
  expect(saved).toHaveBeenCalledTimes(1);
});

test("缺少提示词的素材可直接补填，空白和超过上限的内容不能提交", async () => {
  const { ShowcaseLibrary } = await import("@/pages/admin/settings/showcase/showcase-library");
  const missing = { ...library(7), prompt: "   " };
  list.mockResolvedValueOnce({ items: [missing], page: 1, page_size: 48, total: 1 });
  const accept = mock(async (_entries: ShowcaseLibraryItem[]) => {});
  page = await dom.mount(
    <ShowcaseLibrary open onClose={() => {}} addedIds={new Set()} onAdd={accept} />,
  );
  await dom.click(document.querySelector('[aria-pressed="false"]'));
  const submit = () =>
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("添加 1 个"))!;
  expect(submit().disabled).toBe(true);
  const prompt = document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')!;
  await dom.type(prompt, "兔".repeat(81));
  expect(submit().disabled).toBe(true);
  await dom.type(prompt, "  米可兔在云端打板 🎬  ");
  expect(submit().disabled).toBe(false);
  await dom.click(submit());
  expect(accept).toHaveBeenCalledWith([{ ...missing, prompt: "米可兔在云端打板 🎬" }]);
});

test("暂停预览时字幕也暂停，继续播放后从原位置接着打字", async () => {
  const { TypedPrompt } = await import("@/components/showcase/showcase-caption");
  const text = "一只米可兔在云端挥手".repeat(6);
  function Player() {
    const [paused, setPaused] = useState(false);
    return (
      <>
        <button onClick={() => setPaused((v) => !v)}>暂停</button>
        <TypedPrompt text={text} instant={false} paused={paused} />
      </>
    );
  }
  page = await dom.mount(<Player />);
  const content = () => page.container.querySelector("p")?.textContent ?? "";
  const pause = page.container.querySelector("button");
  await dom.click(pause);
  const before = content();
  await dom.flush(100);
  expect(content()).toBe(before);
  await dom.click(pause);
  await dom.flush(100);
  expect(content().length).toBeGreaterThan(before.length);
});

test("排序写入期间新增和移除作品，下一次排序保留新作品并排除已删除的 ID", async () => {
  page = await dom.mount(<Probe />);
  const pending = Promise.withResolvers<null>();
  reorder.mockReturnValueOnce(pending.promise);
  await dom.act(async () => {
    void admin.reorder([two, one, three]);
    void admin.reorder([three, two, one]);
    await admin.remove(two);
    await admin.addFromLibrary([library(4)]);
    pending.resolve(null);
  });
  expect(reorder.mock.calls.at(-1)?.[0]).toEqual([3, 1, 4]);
  expect(order()).toEqual([3, 1, 4]);
});

test("已离开页面时停止启动排队中的设置写入", async () => {
  function Settings() {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button onClick={() => setOpen(false)}>离开</button>
        {open && <Probe />}
      </>
    );
  }
  page = await dom.mount(<Settings />);
  const pending = Promise.withResolvers<ShowcaseSettings>();
  put.mockReturnValueOnce(pending.promise);
  await dom.act(async () => {
    void admin.saveSettings({ ...initial, clip_seconds: 6 });
    void admin.saveSettings({ ...initial, clip_seconds: 7 });
  });
  await dom.click(page.container.querySelector("button"));
  await dom.act(async () => {
    pending.resolve({ ...initial, clip_seconds: 6 });
  });
  expect(put).toHaveBeenCalledTimes(1);
});

test("保存作品失败后重试复用已上传的自选封面", async () => {
  const { ShowcaseSheet } = await import("@/pages/admin/settings/showcase/showcase-sheet");
  const assets = await import("@/api/asset");
  const upload = spyOn(assets, "uploadAsset").mockResolvedValue({ id: "42" } as Awaited<
    ReturnType<typeof assets.uploadAsset>
  >);
  try {
    page = await dom.mount(<ShowcaseSheet open item={one} onClose={() => {}} onSaved={() => {}} />);
    await dom.click(document.querySelectorAll('input[name="cover"]')[1]);
    const fileInput = document.querySelector<HTMLInputElement>('input[accept="image/*"]')!;
    Object.defineProperty(fileInput, "files", {
      value: [new File(["cover"], "image.jpg", { type: "image/jpeg" })],
    });
    await dom.act(async () => {
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    toggle.mockRejectedValueOnce(new Error("offline"));
    const submit = document.querySelector('button[type="submit"]')!;
    await dom.click(submit);
    await dom.click(submit);
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(toggle.mock.calls[1][1].poster_asset_id).toBe(42);
    expect(upload).toHaveBeenCalledTimes(1);
  } finally {
    upload.mockRestore();
  }
});

test("换片保留上个镜头到转场结束，同一作品更换失效的视频后能再次播放", async () => {
  const { ShowcaseLayers } = await import("@/components/showcase/showcase-layers");
  const { useShowcasePlayer } = await import("@/hooks/use-showcase-player");
  const { toPlayerItem } = await import("@/pages/admin/settings/showcase/use-showcase-admin");
  function Player() {
    const [url, setUrl] = useState(two.video_url);
    const player = useShowcasePlayer(
      [toPlayerItem(one), { ...toPlayerItem(two), videoUrl: url }],
      6,
      false,
    );
    return (
      <>
        <button onClick={() => player.goTo(1)}>切换</button>
        <button onClick={() => setUrl("/replacement.mp4")}>替换</button>
        <ShowcaseLayers player={player} />
      </>
    );
  }
  page = await dom.mount(<Player />);
  const [next, replace] = page.container.querySelectorAll("button");
  const active = () =>
    page.container.querySelector<HTMLVideoElement>('[data-role="current"] video');
  const original = active();
  expect(original).not.toBeNull();
  await dom.act(async () => {
    original!.dispatchEvent(new Event("playing"));
  });
  await dom.click(next);
  expect(page.container.querySelector('[data-role="prev"] video') === original).toBe(true);
  await dom.act(async () => {
    active()!.dispatchEvent(new Event("error"));
  });
  expect(active()).toBeNull();
  await dom.click(replace);
  expect(active()?.getAttribute("src")).toBe("/replacement.mp4");
});

test("没有封面时暂停后切到下一条，仍能看到预加载的视频帧", async () => {
  const { ShowcaseLayers } = await import("@/components/showcase/showcase-layers");
  const { useShowcasePlayer } = await import("@/hooks/use-showcase-player");
  const { toPlayerItem } = await import("@/pages/admin/settings/showcase/use-showcase-admin");
  function Player() {
    const player = useShowcasePlayer(
      [toPlayerItem(one), toPlayerItem({ ...two, poster_url: "" })],
      6,
      false,
    );
    return (
      <>
        <button
          onClick={() => {
            player.togglePause();
            player.goTo(1);
          }}
        >
          暂停切换
        </button>
        <ShowcaseLayers player={player} />
      </>
    );
  }
  page = await dom.mount(<Player />);
  const video = page.container.querySelector<HTMLVideoElement>('[data-role="next"] video')!;
  await dom.act(async () => {
    video.dispatchEvent(new Event("loadeddata"));
  });
  await dom.click(page.container.querySelector("button"));
  expect(page.container.querySelector('[data-role="current"] video') === video).toBe(true);
  expect(video.classList.contains("opacity-0")).toBe(false);
});
