import type AdminAnnouncements from "@/pages/admin/settings/announcements";
import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import i18n from "i18next";
import { I18nextProvider } from "react-i18next";

import type { AnnouncementAdminItem } from "@/api/admin/announcement/type";
import { installDom, type DomEnv } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

let dom: DomEnv;
let AnnouncementsSettingsPage: typeof AdminAnnouncements;

beforeAll(async () => {
  dom = await installDom();
  AnnouncementsSettingsPage = (await import("@/pages/admin/settings/announcements")).default;
});

afterAll(() => dom?.restore());

test("切换英文后更新公告页面与列表操作，公告原文保留", async () => {
  const locale = i18n.cloneInstance({ lng: "zh-CN" });
  await locale.changeLanguage("zh-CN");
  const item: AnnouncementAdminItem = {
    id: 1,
    title: "停机维护",
    enabled: true,
    starts_at: null,
    ends_at: null,
    sort: 0,
    status: "live",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
  const get = spyOn(service, "get").mockResolvedValue({ items: [item] });
  const page = await dom.mount(
    <I18nextProvider i18n={locale}>
      <AnnouncementsSettingsPage />
    </I18nextProvider>,
  );

  try {
    expect(page.container.querySelector("h1")?.textContent).toBe("公告");
    await dom.act(() => locale.changeLanguage("en-US").then(() => undefined));
    expect(page.container.querySelector("h1")?.textContent).toBe("Announcements");
    expect(page.container.querySelector('[aria-label="Drag to reorder"]')).not.toBeNull();
    expect(page.container.textContent).toContain(item.title);
  } finally {
    await page.unmount();
    get.mockRestore();
  }
});

const announcements = [1, 2, 3].map((id) => ({
  id,
  title: "片场公告 " + id,
  enabled: true,
  starts_at: null,
  ends_at: null,
  sort: id,
  status: "live" as const,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
}));

test("公告可键盘排序并保留焦点，请求中避免重复排序，失败后恢复最后确认的顺序", async () => {
  const pending = Promise.withResolvers<null>();
  const get = spyOn(service, "get")
    .mockResolvedValueOnce({ items: announcements })
    .mockRejectedValue(new Error("network"));
  const put = spyOn(service, "put").mockReturnValue(pending.promise);
  const page = await dom.mount(<AnnouncementsSettingsPage />);
  try {
    const rows = () =>
      [...page.container.querySelectorAll("li")].map((row) => row.querySelector("p")?.textContent);
    const drag = page.container.querySelector<HTMLButtonElement>('[aria-label="拖动排序"]')!;
    drag.focus();
    const move = () =>
      dom.act(() => {
        drag.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
        );
      });
    await move();
    expect(rows()).toEqual(["片场公告 2", "片场公告 1", "片场公告 3"]);
    expect(document.activeElement).toBe(drag);
    await move();
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0][1]).toEqual({ ids: [2, 1, 3] });
    await dom.act(async () => pending.reject(new Error("offline")));
    expect(rows()).toEqual(announcements.map((item) => item.title));
    expect(page.container.textContent).toContain("重试");
  } finally {
    pending.resolve(null);
    await page.unmount();
    get.mockRestore();
    put.mockRestore();
  }
});

test("编辑预览不能抢焦点，快速重复提交时只创建一次，失败后保留标题", async () => {
  const get = spyOn(service, "get").mockResolvedValue({ items: [] });
  const pending = Promise.withResolvers<null>();
  const post = spyOn(service, "post").mockReturnValue(pending.promise);
  const page = await dom.mount(<AnnouncementsSettingsPage />);
  try {
    await dom.click(
      [...page.container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "新建公告",
      ),
    );
    const input = document.querySelector<HTMLInputElement>("#announcement-title")!;
    await dom.type(input, "新素材已上线");
    expect(document.querySelector(".announcement-row")?.closest("[inert]")).not.toBeNull();
    const form = input.closest("form")!;
    await dom.act(() => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(post).toHaveBeenCalledTimes(1);
    expect(input.disabled).toBe(true);
    await dom.act(async () => pending.reject(new Error("offline")));
    expect(input.value).toBe("新素材已上线");
    expect(input.disabled).toBe(false);
  } finally {
    pending.resolve(null);
    await page.unmount();
    post.mockRestore();
    get.mockRestore();
  }
});
