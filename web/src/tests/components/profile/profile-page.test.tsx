import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import i18n from "i18next";
import { MemoryRouter } from "react-router";

import { mapMe } from "@/api/me";
import type { BackendMeDto } from "@/api/me/type";
import { useScene } from "@/components/miiqo/scene";
import ProfilePage from "@/pages/profile";
import { useMeStore } from "@/store/me";
import { installDom, type DomEnv } from "@/tests/helpers/dom";
import { displayName } from "@/utils/profile/profile-rules";
import service from "@/utils/requests/service";

const account: BackendMeDto = {
  id: 73,
  username: "miiqo_18da379e60fe125a",
  email: "creator@example.com",
  nickname: "",
  avatar_url: "",
  role: "user",
  email_verified_at: null,
  created_at: "2026-11-07T12:00:00Z",
};

let dom: DomEnv;
const previous = useMeStore.getState();
const previousScene = useScene.getState();
const language = i18n.language;
let unmount: (() => Promise<void>) | undefined;

beforeAll(async () => {
  dom = await installDom();
});

afterEach(async () => {
  await unmount?.();
  unmount = undefined;
  useMeStore.setState(previous, true);
  useScene.setState(previousScene, true);
  localStorage.clear();
  await i18n.changeLanguage(language);
  document.body.replaceChildren();
});

afterAll(() => dom.restore());

async function openProfile(user: BackendMeDto | null, tab = "profile") {
  if (user) useMeStore.getState().setMe(mapMe(user));
  const view = await dom.mount(
    <MemoryRouter initialEntries={["/profile?tab=" + tab]}>
      <ProfilePage />
    </MemoryRouter>,
  );
  unmount = view.unmount;
  return view.container;
}

const button = (label: string) =>
  [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === label);

test("注册落点展示欢迎语、登录邮箱和独立的只读 Miiqo ID，昵称可以重复", async () => {
  const page = await openProfile(account);
  const fallback = displayName(mapMe(account));
  expect(page.textContent).toContain("欢迎来到 Miiqo");
  expect(page.querySelector("h1")?.textContent).toBe(fallback);
  expect(fallback).not.toBe(account.username);
  expect(page.querySelector("#profile-nickname-hint")?.textContent).toContain(fallback);
  expect(page.textContent).toContain(account.email);
  expect(page.textContent).toContain("@" + account.username);
  expect(page.textContent).toContain("昵称可以重复");
  expect(page.querySelector("a[href='/']")?.textContent).toContain("返回创作");
  const tabs = [...page.querySelectorAll('[role="tab"]')];
  expect(tabs.map((item) => item.textContent)).toEqual(["概览", "胡萝卜", "资料", "安全"]);
  expect(tabs[2].getAttribute("aria-selected")).toBe("true");
  const handle = page.querySelector<HTMLInputElement>("#profile-username")!;
  expect(handle.value).toBe(account.username);
  expect(handle.readOnly).toBe(true);
  expect(page.querySelector<HTMLInputElement>("#profile-nickname")?.placeholder).toBe(fallback);
  expect(button("移除头像")).toBeUndefined();
});

test("封面只用一层天空，切换场景时保留昵称草稿与焦点", async () => {
  const page = await openProfile(account);
  const input = page.querySelector<HTMLInputElement>("#profile-nickname")!;
  input.focus();
  await dom.type(input, "写到一半");
  for (const scene of ["sky", "sunset", "night"] as const) {
    await dom.act(async () => useScene.setState({ scene }));
    const layers = page.querySelectorAll(".mq-layer");
    expect(layers).toHaveLength(1);
    expect(layers[0].getAttribute("data-sky")).toBe(scene);
    expect(layers[0].getAttribute("aria-hidden")).toBe("true");
    expect(layers[0].querySelectorAll("img.mq-clouds")).toHaveLength(1);
    expect(document.activeElement?.id).toBe("profile-nickname");
    expect(input.value).toBe("写到一半");
  }
});

test("从安全页编辑资料，聚焦昵称，只保存去掉首尾空格后的昵称", async () => {
  const page = await openProfile(account, "security");
  expect(page.querySelector('input[autocomplete="current-password"]')).not.toBeNull();
  await dom.click(button("编辑资料"));
  const nickname = page.querySelector<HTMLInputElement>("#profile-nickname")!;
  expect(document.activeElement?.id).toBe("profile-nickname");
  expect(button("保存")?.disabled).toBe(true);
  await dom.type(nickname, "风".repeat(33));
  expect(nickname.getAttribute("aria-invalid")).toBe("true");
  expect(button("保存")?.disabled).toBe(true);
  const patch = spyOn(service, "patch").mockResolvedValue({ ...account, nickname: "小风" });
  try {
    await dom.type(nickname, "  小风  ");
    expect(
      nickname.closest('[data-slot="input-group"]')?.querySelector('button[type="submit"]') ===
        button("保存"),
    ).toBe(true);
    await dom.click(button("保存"));
    expect(patch).toHaveBeenCalledWith("/me", { nickname: "小风" });
    expect(page.querySelector("h1")?.textContent).toBe("小风");
    expect(page.textContent).not.toContain("欢迎来到 Miiqo");
    expect(button("保存")?.disabled).toBe(true);
    await dom.type(nickname, "");
    expect(page.querySelector("#profile-nickname-hint")?.textContent).toContain(
      displayName(mapMe(account)),
    );
    await dom.click(button("编辑资料"));
    expect(document.activeElement?.id).toBe("profile-nickname");
  } finally {
    patch.mockRestore();
  }
});

test("头像入口定位上传按钮，移除需确认，完成后恢复默认头像", async () => {
  const page = await openProfile(
    { ...account, nickname: "橘子", avatar_url: "/files/avatar.webp" },
    "security",
  );
  await dom.click(page.querySelector('[aria-label="编辑头像"]'));
  expect(document.activeElement?.id).toBe("profile-upload");
  const remove = spyOn(service, "delete").mockResolvedValue({ ...account, nickname: "橘子" });
  try {
    await dom.click(button("移除头像"));
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("默认头像");
    expect(remove).not.toHaveBeenCalled();
    await dom.click(button("移除"));
    expect(remove).toHaveBeenCalledWith("/me/avatar");
    expect(useMeStore.getState().me?.avatarUrl).toBeNull();
    expect(page.querySelector('.profile-portrait img[src$="miiqo.png"]')).not.toBeNull();
    expect(button("移除头像")).toBeUndefined();
  } finally {
    remove.mockRestore();
  }
});

test("旧账号可使用英文资料页，保留角色、原用户名与安全入口", async () => {
  await i18n.changeLanguage("en-US");
  const page = await openProfile({ ...account, username: "editor", email: "", role: "admin" });
  expect(page.textContent).toContain("Administrator");
  expect(page.textContent).toContain("@editor");
  expect(page.querySelector("a[href='/']")?.textContent).toContain("Back to studio");
  expect(page.textContent).not.toContain("Welcome to Miiqo");
  await dom.click(button("Security"));
  await dom.act(async () => {
    await new Promise<number>((resolve) => window.requestAnimationFrame(resolve));
  });
  expect(page.querySelector("#pw-confirm")).not.toBeNull();
  expect(page.querySelector("#pw-confirm")?.closest("form")?.getAttribute("aria-busy")).toBe(
    "false",
  );
});

test("资料加载失败后可以重试，加载和失败时均能返回创作", async () => {
  const loading = Promise.withResolvers<BackendMeDto>();
  const get = spyOn(service, "get").mockReturnValueOnce(loading.promise).mockResolvedValue(account);
  try {
    useMeStore.setState({ me: null, status: "idle" });
    const page = await openProfile(null);
    expect(page.querySelector('header [aria-busy="true"]')).not.toBeNull();
    expect(page.querySelector("a[href='/']")).not.toBeNull();
    await dom.act(async () => loading.reject(new Error("offline")));
    expect(page.querySelector('[role="alert"]')?.textContent).toContain("个人资料加载失败");
    expect(page.querySelector("a[href='/']")).not.toBeNull();
    await dom.click(button("重试"));
    expect(page.querySelector("h1")?.textContent).toBe(displayName(mapMe(account)));
  } finally {
    get.mockRestore();
  }
});

test("本机封面按账号恢复，选择失效后可退回天空并保留昵称输入", async () => {
  localStorage.setItem("miiqo-profile-cover:73", "142");
  localStorage.setItem("miiqo-profile-cover:74", "143");
  const request = spyOn(service, "get").mockResolvedValue({
    id: 142,
    url: "/files/sea.webm",
    kind: "video",
  });
  try {
    const page = await openProfile({ ...account, nickname: "导演" });
    const media = page.querySelector<HTMLVideoElement>(".profile-cover video")!;
    expect(media.getAttribute("src")).toBe("/files/sea.webm");
    expect(media.muted).toBe(true);
    expect(media.playsInline).toBe(true);
    expect(request.mock.calls.some(([url]) => url === "/assets/143")).toBe(false);
    const nickname = page.querySelector<HTMLInputElement>("#profile-nickname")!;
    await dom.type(nickname, "海浪");
    await dom.act(() => {
      media.dispatchEvent(new dom.win.Event("error"));
    });
    expect(page.querySelector(".profile-cover video")).toBeNull();
    expect(page.querySelector(".profile-cover .mq-layer")).not.toBeNull();
    await dom.click(page.querySelector('[aria-label="更换封面"]'));
    const restore = Array.from(document.querySelectorAll('[role="menuitem"]')).find((n) =>
      n.textContent?.includes("恢复默认封面"),
    );
    await dom.click(restore);
    expect(localStorage.getItem("miiqo-profile-cover:73")).toBeNull();
    expect(localStorage.getItem("miiqo-profile-cover:74")).toBe("143");
    expect(nickname.value).toBe("海浪");
  } finally {
    request.mockRestore();
  }
});

test("注册落点不拉取作品，进入概览才加载作品列表", async () => {
  const get = spyOn(service, "get").mockImplementation(async (path) => {
    if (path === "/me/creator")
      return { id: "73", name: "", bio: "", public: false, show_avatar: false, works: [] };
    if (path === "/canvas")
      return { list: [{ id: 30, title: "晨雾", updated_at: "2026-01-01T12:00:00Z" }] };
    if (path === "/dramas" || path === "/marketing-projects") return { list: [] };
    throw new Error("unused");
  });
  try {
    const page = await openProfile(account);
    expect(get.mock.calls.some(([path]) => path === "/canvas")).toBe(false);
    await dom.click(button("概览"));
    expect(page.querySelector('a[href="/canvas/30"]')?.textContent).toContain("晨雾");
  } finally {
    get.mockRestore();
  }
});

test("昵称失焦自动保存，未写入前提醒刷新，成功后身份卡和刷新读数一致", async () => {
  const page = await openProfile(account);
  const input = page.querySelector<HTMLInputElement>("#profile-nickname")!;
  const saved = { ...account, nickname: "星河🐰" };
  const patch = spyOn(service, "patch").mockResolvedValue(saved);
  const refresh = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  try {
    input.focus();
    await dom.type(input, " 星河🐰 ");
    expect(refresh()).toBe(false);
    await dom.act(async () => input.blur());
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith("/me", { nickname: saved.nickname });
    expect(page.querySelector("h1")?.textContent).toBe(saved.nickname);
    expect(input.value).toBe(saved.nickname);
    expect(refresh()).toBe(true);
    input.focus();
    await dom.act(async () => input.blur());
    expect(patch).toHaveBeenCalledTimes(1);
  } finally {
    patch.mockRestore();
  }
});

test("旧资料不覆盖昵称草稿，保存失败允许手动重试，清空须确认保存", async () => {
  const page = await openProfile({ ...account, nickname: "旧名字" });
  const input = page.querySelector<HTMLInputElement>("#profile-nickname")!;
  const patch = spyOn(service, "patch")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ...account, nickname: "新名字" })
    .mockResolvedValueOnce(account);
  try {
    input.focus();
    await dom.type(input, "新名字");
    await dom.act(async () => useMeStore.getState().setMe(mapMe(account)));
    expect(input.value).toBe("新名字");
    await dom.act(async () => input.blur());
    expect(page.querySelector("#profile-nickname-hint")?.textContent).toContain("保存失败");
    expect(input.value).toBe("新名字");
    await dom.click(button("保存"));
    expect(page.querySelector("h1")?.textContent).toBe("新名字");
    input.focus();
    await dom.type(input, "");
    await dom.act(async () => input.blur());
    expect(patch).toHaveBeenCalledTimes(2);
    await dom.click(button("保存"));
    expect(patch).toHaveBeenLastCalledWith("/me", { nickname: "" });
    expect(page.querySelector("h1")?.textContent).toBe(displayName(mapMe(account)));
  } finally {
    patch.mockRestore();
  }
});

test("另一个标签页已切换账号时不会把草稿写给新账号", async () => {
  const page = await openProfile(account);
  const input = page.querySelector<HTMLInputElement>("#profile-nickname")!;
  const patch = spyOn(service, "patch").mockResolvedValue({ ...account, id: 74 });
  try {
    input.focus();
    await dom.type(input, "小风");
    localStorage.setItem(
      "video_design_token",
      "demo." + btoa(JSON.stringify({ user_id: 74 })) + ".demo",
    );
    await dom.act(async () => input.blur());
    expect(patch).not.toHaveBeenCalled();
    expect(page.querySelector("#profile-nickname-hint")?.textContent).toContain("账号已切换");
  } finally {
    patch.mockRestore();
  }
});

test("切换到安全页时保存失败，返回后保留草稿和重试提示", async () => {
  const page = await openProfile(account);
  const input = page.querySelector<HTMLInputElement>("#profile-nickname")!;
  const request = Promise.withResolvers<BackendMeDto>();
  const patch = spyOn(service, "patch").mockReturnValueOnce(request.promise);
  try {
    input.focus();
    await dom.type(input, "小风");
    await dom.act(async () => input.blur());
    expect(patch).toHaveBeenCalledTimes(1);
    await dom.click(button("安全"));
    await dom.act(async () => request.reject(new Error("offline")));
    await dom.click(button("资料"));
    expect(page.querySelector<HTMLInputElement>("#profile-nickname")?.value).toBe("小风");
    expect(page.querySelector("#profile-nickname-hint")?.textContent).toContain("保存失败");
  } finally {
    patch.mockRestore();
  }
});
