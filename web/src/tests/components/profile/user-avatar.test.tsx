import { expect, test } from "bun:test";
import { MemoryRouter, Route, Routes } from "react-router";
import { useState } from "react";
import i18n from "i18next";

import type { MeDto } from "@/api/me/type";
import { useMeStore } from "@/store/me";
import { installDom } from "@/tests/helpers/dom";
import { displayName } from "@/utils/profile/profile-rules";
import { setToken } from "@/utils/storage/token";

const me: MeDto = {
  id: "42",
  nickname: "",
  username: "miiqo_0123456789abcdef",
  email: "private@example.test",
  avatarUrl: null,
  role: "user",
  createdAt: "2026-10-01T00:00:00Z",
  emailVerifiedAt: null,
  locale: "",
};

const rabbit = '[data-slot="avatar-fallback"] img[src$="/miiqo.png"]';

test("同一个账号在不同尺寸复用兔子底色，上传、移除及加载失败都能正确切换", async () => {
  const dom = await installDom();
  const { UserAvatar } = await import("@/components/user-avatar");
  function Preview() {
    const [src, setSrc] = useState<string | null>(null);
    return (
      <>
        <UserAvatar userId={me.id} name="林间" src={src} size={72} />
        <UserAvatar userId={me.id} name="New name" size={32} />
        <UserAvatar userId="43" name="林间" />
        <button onClick={() => setSrc(src ? null : "/files/test.webp")}>切换</button>
      </>
    );
  }
  const view = await dom.mount(<Preview />);
  try {
    const { container } = view;
    const avatar = container.querySelector('[data-slot="avatar"]')!;
    const toggle = container.querySelector("button");
    const colors = Array.from(container.querySelectorAll(rabbit), (img) =>
      img.parentElement?.getAttribute("style"),
    );
    expect(colors).toHaveLength(3);
    expect(colors[0]).toBe(colors[1]);
    expect(colors[0]).not.toBe(colors[2]);
    await dom.click(toggle);
    const upload = avatar.querySelector('img[src="/files/test.webp"]')!;
    await dom.act(async () => {
      upload.dispatchEvent(new dom.win.Event("load"));
    });
    expect(upload.getAttribute("alt")).toBe(i18n.t("common:account.avatarAlt", { name: "林间" }));
    expect(avatar.querySelector(rabbit)).toBeNull();
    await dom.click(toggle);
    expect(avatar.querySelector('[data-slot="avatar-image"]')).toBeNull();
    expect(avatar.querySelector(rabbit)).toBeTruthy();
    await dom.click(toggle);
    await dom.act(async () => {
      avatar
        .querySelector('img[src="/files/test.webp"]')!
        .dispatchEvent(new dom.win.Event("error"));
    });
    expect(avatar.querySelector(rabbit)).toBeTruthy();
  } finally {
    await view.unmount();
    dom.restore();
  }
});

test("账号入口与菜单共用兔子和默认名，加载或改昵称时隐藏自动账号和邮箱", async () => {
  const dom = await installDom();
  const { SidebarAccount } = await import("@/components/home/sidebar-account");
  const { SidebarProvider } = await import("@/components/ui/sidebar");
  const { DropdownMenuItem } = await import("@/components/ui/dropdown-menu");
  const previous = useMeStore.getState();
  useMeStore.setState({ me: null, status: "loading" });
  setToken("test." + btoa(JSON.stringify({ username: me.username })) + ".test", 0);
  const view = await dom.mount(
    <MemoryRouter>
      <SidebarProvider>
        <SidebarAccount>
          <DropdownMenuItem>管理后台</DropdownMenuItem>
        </SidebarAccount>
        <Routes>
          <Route path="/" element={null} />
          <Route path="/profile" element={<main id="profile-page" />} />
        </Routes>
      </SidebarProvider>
    </MemoryRouter>,
  );
  try {
    const trigger = view.container.querySelector('[data-slot="nav-user"] button')!;
    expect(trigger.textContent).toContain(i18n.t("common:account.fallbackName"));
    expect(trigger.outerHTML).not.toContain(me.username);
    await dom.act(async () => useMeStore.getState().setMe(me));
    expect(trigger.textContent).toContain(displayName(me));
    expect(trigger.querySelector(rabbit)).toBeTruthy();
    expect(useMeStore.getState().me?.avatarUrl).toBeNull();
    await dom.click(trigger);
    const menu = document.querySelector('[role="menu"]')!;
    expect(menu.querySelector(rabbit)).toBeTruthy();
    expect(menu.textContent).toContain(displayName(me));
    expect(menu.textContent).toContain("管理后台");
    expect(menu.textContent).toContain(i18n.t("common:account.cli"));
    expect(menu.textContent).toContain(i18n.t("common:account.logout"));
    await dom.act(async () => useMeStore.getState().setMe({ ...me, nickname: "小画家" }));
    expect(menu.textContent).toContain("小画家");
    expect(document.body.innerHTML).not.toContain(me.username);
    expect(document.body.innerHTML).not.toContain(me.email);
    const profile = Array.from(menu.querySelectorAll('[role="menuitem"]')).find(
      (item) => item.textContent === i18n.t("common:account.profile"),
    );
    await dom.click(profile);
    expect(view.container.querySelector("#profile-page")).toBeTruthy();
  } finally {
    await view.unmount();
    /** 菜单归还焦点产生的 selectionchange 由 jsdom 在下一轮派发。 */
    await dom.flush();
    useMeStore.setState(previous);
    dom.restore();
  }
});

test("手机端账号菜单向上打开，键盘能展开和收起", async () => {
  const dom = await installDom();
  Object.defineProperty(dom.win, "innerWidth", { value: 390, configurable: true });
  const { NavUser } = await import("@/components/admin-ui/nav-user");
  const { SidebarProvider } = await import("@/components/ui/sidebar");
  const view = await dom.mount(
    <SidebarProvider>
      <NavUser name="林间" initials="林" userId={me.id} />
    </SidebarProvider>,
  );
  try {
    const trigger = view.container.querySelector<HTMLButtonElement>(
      '[data-slot="nav-user"] button',
    )!;
    const press = (target: Element, key: string) =>
      dom.act(async () => {
        target.dispatchEvent(
          new dom.win.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        );
      });
    trigger.focus();
    await press(trigger, "ArrowDown");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const menu = document.querySelector('[role="menu"]')!;
    expect(menu.getAttribute("data-side")).toBe("top");
    await press(menu, "Escape");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  } finally {
    await view.unmount();
    await dom.flush();
    dom.restore();
  }
});
