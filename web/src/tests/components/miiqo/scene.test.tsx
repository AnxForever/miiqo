import { afterEach, expect, setSystemTime, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import i18n from "i18next";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";

import { useScene } from "@/components/miiqo/scene";
import { useConversationsStore } from "@/store/conversations";
import { useMeStore } from "@/store/me";
import { installDom, installStaticMotionDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

const original = useScene.getState();
const localTime = (hour: number, minute = 0) => new Date(2026, 5, 10, hour, minute);

afterEach(() => {
  setSystemTime();
  useScene.setState(original, true);
});

test.each([
  [0, 0, "night"],
  [5, 59, "night"],
  [6, 0, "sky"],
  [16, 59, "sky"],
  [17, 0, "sunset"],
  [18, 59, "sunset"],
  [19, 0, "night"],
  [23, 59, "night"],
] as const)("跟随当地时间 %i:%i 时显示 %s", (hour, minute, scene) => {
  setSystemTime(localTime(hour, minute));
  useScene.getState().choose("auto");
  expect(useScene.getState().scene).toBe(scene);
});

test("服务端可以渲染场景菜单，初始选择为跟随时间", async () => {
  const { SceneMenu } = await import("@/components/miiqo/scene-menu");
  expect(renderToStaticMarkup(<SceneMenu />)).toContain("mq-theme");
  expect(useScene.getInitialState().mode).toBe("auto");
});

test("从首页进入个人中心后继续自动换景，恢复可见时校时，外壳卸载后停止", async () => {
  const dom = await installStaticMotionDom();
  const { default: HomeLayout } = await import("@/pages/home/layout");
  const { default: ProfilePage } = await import("@/pages/profile");
  const router = createMemoryRouter([
    {
      element: <HomeLayout />,
      children: [
        { index: true, element: <div /> },
        { path: "profile", element: <ProfilePage /> },
      ],
    },
  ]);
  const get = spyOn(service, "get").mockResolvedValue({ items: [] });
  const load = spyOn(useConversationsStore.getState(), "load").mockResolvedValue(undefined);
  const fetchMe = spyOn(useMeStore.getState(), "fetchMe").mockResolvedValue(undefined);
  const schedule = spyOn(window, "setTimeout");
  const cancel = spyOn(window, "clearTimeout");
  setSystemTime(localTime(16, 59));
  let cleanup: (() => Promise<void>) | undefined;
  try {
    const view = await dom.mount(<RouterProvider router={router} />);
    cleanup = view.unmount;
    expect(view.container.querySelector(".mq-theme")).not.toBeNull();
    expect(schedule.mock.calls.filter(([, delay]) => delay === 60_000)).toHaveLength(1);
    const first = schedule.mock.calls.findIndex(([, delay]) => delay === 60_000);
    const tick = schedule.mock.calls[first][0];

    await dom.act(() => router.navigate("/profile?tab=profile"));
    expect(view.container.querySelector(".mq-theme")).toBeNull();
    const cover = () =>
      view.container.querySelector(".profile-cover .mq-layer")?.getAttribute("data-sky");
    expect(cover()).toBe("sky");
    expect(cancel).not.toHaveBeenCalledWith(schedule.mock.results[first].value);
    setSystemTime(localTime(17));
    await dom.act(() => (tick as () => void)());
    expect(cover()).toBe("sunset");

    const setHidden = (hidden: boolean) =>
      dom.act(() => {
        Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
        document.dispatchEvent(new Event("visibilitychange"));
      });
    setSystemTime(localTime(19));
    await setHidden(true);
    expect(cover()).toBe("sunset");
    await setHidden(false);
    expect(cover()).toBe("night");
    expect(view.container.querySelector('[data-shell="home"]')?.getAttribute("data-scene")).toBe(
      "night",
    );
    const overnight = schedule.mock.calls.findIndex(([, delay]) => delay === 11 * 3_600_000);
    expect(overnight).toBeGreaterThanOrEqual(0);
    expect(sessionStorage.getItem("miiqo-scene")).toBeNull();

    await view.unmount();
    cleanup = undefined;
    expect(cancel).toHaveBeenCalledWith(schedule.mock.results[overnight].value);
    setSystemTime(localTime(8));
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(useScene.getState().scene).toBe("night");
  } finally {
    await cleanup?.();
    router.dispose();
    get.mockRestore();
    load.mockRestore();
    fetchMe.mockRestore();
    schedule.mockRestore();
    cancel.mockRestore();
    await dom.flush();
    dom.restore();
  }
});

test("首项为跟随时间，手动选择在当前标签页锁定，切回自动不改全站偏好", async () => {
  const dom = await installStaticMotionDom();
  const { SceneMenu } = await import("@/components/miiqo/scene-menu");
  const { HomeShell } = await import("@/pages/home/layout");
  const router = createMemoryRouter([
    {
      path: "/",
      element: (
        <HomeShell guest>
          <SceneMenu />
        </HomeShell>
      ),
    },
  ]);
  const { useSettingsStore } = await import("@/store/settings");
  const update = spyOn(useSettingsStore.getState(), "updateSettings").mockImplementation(() => {});
  setSystemTime(localTime(10));
  const view = await dom.mount(<RouterProvider router={router} />);
  const openMenu = async () => {
    await dom.click(view.container.querySelector(".mq-theme"));
    return Array.from(document.querySelectorAll('[role="menuitemradio"]'));
  };
  try {
    const options = await openMenu();
    expect(options).toHaveLength(4);
    expect(options[0].textContent).toBe(i18n.t("home:miiqo.auto"));
    expect(options[0].querySelector("svg.lucide-clock")).not.toBeNull();
    expect(options[0].getAttribute("aria-checked")).toBe("true");
    expect(update).not.toHaveBeenCalled();

    await dom.click(options[3]);
    expect(sessionStorage.getItem("miiqo-scene")).toBe("night");
    expect(update).toHaveBeenCalledWith("theme", "dark");
    setSystemTime(localTime(18));
    await dom.act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(useScene.getState().scene).toBe("night");

    const reopened = await openMenu();
    expect(reopened[3].getAttribute("aria-checked")).toBe("true");
    await dom.click(reopened[0]);
    expect(useScene.getState().scene).toBe("sunset");
    expect(sessionStorage.getItem("miiqo-scene")).toBeNull();
    setSystemTime(localTime(6));
    await dom.act(() => {
      window.dispatchEvent(new Event("pageshow"));
    });
    expect(useScene.getState().scene).toBe("sky");
    expect(update).toHaveBeenCalledTimes(1);
  } finally {
    await view.unmount();
    router.dispose();
    update.mockRestore();
    await dom.flush();
    dom.restore();
  }
});

test("切换时新天空覆盖旧天空，快速切换后只保留最后一层，草稿保持挂载", async () => {
  const dom = await installDom();
  dom.win.HTMLCanvasElement.prototype.getContext = () => null;
  const { Studio } = await import("@/components/miiqo/studio");
  useScene.getState().choose("sky");
  const view = await dom.mount(
    <Studio>
      <textarea defaultValue="海边的晚霞" />
    </Studio>,
  );
  const prompt = view.container.querySelector("textarea");
  const layers = () =>
    [...document.querySelectorAll(".mq-sky .mq-layer")].map((el) => el.getAttribute("data-sky"));
  try {
    expect(layers()).toEqual(["sky"]);
    await dom.act(() => useScene.getState().choose("sunset"));
    expect(layers()).toEqual(["sky", "sunset"]);
    await dom.act(() => useScene.getState().choose("night"));
    expect(layers()).toEqual(["sunset", "night"]);
    const incoming = document.querySelector(".mq-sky [data-sky=night]")!;
    await dom.act(() => {
      incoming.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(layers()).toEqual(["night"]);
    expect(view.container.querySelector("textarea") === prompt).toBe(true);
    expect(prompt?.value).toBe("海边的晚霞");
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("标签页存储不可用时仍能手动选择和切回自动", async () => {
  const dom = await installDom();
  try {
    Object.defineProperty(dom.win, "sessionStorage", {
      get() {
        throw new DOMException("存储不可用", "SecurityError");
      },
    });
    setSystemTime(localTime(18));
    useScene.getState().choose("sky");
    expect(useScene.getState().scene).toBe("sky");
    useScene.getState().choose("auto");
    expect(useScene.getState().scene).toBe("sunset");
  } finally {
    dom.restore();
  }
});

test("跟随系统时顶栏同步显示明暗，手动切换会锁定相反的主题", async () => {
  const dom = await installDom();
  const media = Object.assign(new dom.win.EventTarget(), {
    matches: false,
    media: "(prefers-color-scheme: dark)",
  });
  const originalMatch = window.matchMedia;
  window.matchMedia = (query) =>
    query === media.media ? (media as MediaQueryList) : originalMatch(query);
  const { ThemeToggle } = await import("@/components/theme-toggle");
  const { useSettingsStore } = await import("@/store/settings");
  const prev = useSettingsStore.getState();
  prev.updateSettings("theme", "system");
  const view = await dom.mount(<ThemeToggle />);
  try {
    const button = view.container.querySelector("button")!;
    expect(button.getAttribute("aria-label")).toBe(i18n.t("common:theme.toDark"));
    await dom.act(async () => {
      media.matches = true;
      media.dispatchEvent(new Event("change"));
    });
    expect(button.getAttribute("aria-label")).toBe(i18n.t("common:theme.toLight"));
    await dom.click(button);
    expect(useSettingsStore.getState().theme).toBe("light");
    expect(button.getAttribute("aria-label")).toBe(i18n.t("common:theme.toDark"));
  } finally {
    await view.unmount();
    useSettingsStore.setState(prev, true);
    dom.restore();
  }
});

test("共享外壳不能用天空背景覆盖工作区的卡片颜色和原生控件主题", () => {
  const css = readFileSync(join(import.meta.dir, "../../../components/miiqo/studio.css"), "utf8");
  const rules = [
    ...css.matchAll(/^\[data-shell="home"\](?:\[data-scene="\w+"\])?\s*\{([^}]*)\}/gm),
  ];
  expect(rules.length).toBeGreaterThan(0);
  for (const [, declarations] of rules) {
    expect(declarations).not.toMatch(/(?:--card(?:-foreground)?|color-scheme)\s*:/);
  }
});
