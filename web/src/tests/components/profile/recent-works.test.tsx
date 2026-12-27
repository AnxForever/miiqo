import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import { MemoryRouter } from "react-router";
import i18n from "i18next";

import { RecentWorks } from "@/pages/profile/recent-works";
import { useMarketingStore } from "@/store/marketing";
import { installDom, type DomEnv } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

let dom: DomEnv;
let unmount: (() => Promise<void>) | undefined;
let get: ReturnType<typeof spyOn>;
const initial = useMarketingStore.getState();
const language = i18n.language;

beforeAll(async () => {
  dom = await installDom();
});
afterEach(async () => {
  await unmount?.();
  unmount = undefined;
  get?.mockRestore();
  useMarketingStore.setState(initial, true);
  await i18n.changeLanguage(language);
  document.body.replaceChildren();
});
afterAll(() => dom.restore());

async function open(fetch: (path: string) => Promise<unknown>) {
  get = spyOn(service, "get").mockImplementation(fetch);
  const view = await dom.mount(
    <MemoryRouter>
      <RecentWorks />
    </MemoryRouter>,
  );
  unmount = view.unmount;
  return view.container;
}

const project = (id: string, title: string, day: number) => ({
  id,
  title,
  updated_at: "2026-11-" + day + "T01:30:00Z",
});

test("三类作品按更新时间混排，保留同号项目和正确的编辑地址，坏图退回占位", async () => {
  const page = await open(async (path) => {
    if (path === "/canvas") return { list: [project("5", "海滩", 23), project("22", "较早", 17)] };
    if (path === "/dramas")
      return {
        list: [
          {
            ...project("5", "海岸线", 25),
            status: "ready",
            episode_count: 2,
            locked_count: 1,
            cover_url: "/files/shore.webp",
          },
        ],
      };
    if (path === "/marketing-projects")
      return { list: [{ ...project("5", "春日新品", 24), script_counts: { done: 3 } }] };
    throw new Error(path);
  });
  const links = Array.from(page.querySelectorAll<HTMLAnchorElement>("[data-work-kind]"));
  expect(links.map((a) => a.getAttribute("href"))).toEqual([
    "/drama/5",
    "/marketing/5",
    "/canvas/5",
  ]);
  expect(links[2].target).toBe("_blank");
  expect(links[1].textContent).toContain("3");
  expect(page.textContent).not.toContain("较早");
  expect(page.querySelector('a[href="/canvases?scope=all"]')).not.toBeNull();
  const cover = links[0].querySelector("img")!;
  await dom.act(() => {
    cover.dispatchEvent(new dom.win.Event("error"));
  });
  expect(links[0].querySelector("img")).toBeNull();
  expect(links[0].textContent).toContain("海岸线");
});

test("单一类别失败保留可用作品，重试只查询失败类别", async () => {
  let failed = true;
  const page = await open(async (path) => {
    if (path === "/dramas" && failed) throw new Error("offline");
    if (path === "/dramas") return { list: [{ ...project("d", "暴雨", 28), status: "analyzing" }] };
    return { list: path === "/canvas" ? [project("c", "云海", 22)] : [] };
  });
  expect(page.querySelector('a[href="/canvas/c"]')).not.toBeNull();
  expect(page.querySelector('[data-slot="first-work"]')).toBeNull();
  failed = false;
  await dom.click(page.querySelector("button"));
  expect(page.querySelector('a[href="/drama/d"]')).not.toBeNull();
  expect(get.mock.calls.filter(([p]) => p === "/canvas")).toHaveLength(1);
  expect(get.mock.calls.filter(([p]) => p === "/dramas")).toHaveLength(2);
  expect(page.querySelector("button")).toBeNull();
});

test("加载中、全失败和英文首次创作各有独立反馈", async () => {
  await i18n.changeLanguage("en-US");
  const wait = Promise.withResolvers<unknown>();
  let retry = false;
  const page = await open(() => (retry ? Promise.resolve({ list: [] }) : wait.promise));
  expect(page.querySelector('[aria-busy="true"]')).not.toBeNull();
  expect(page.querySelector('[data-slot="first-work"]')).toBeNull();
  await dom.act(async () => {
    wait.reject(new Error("offline"));
  });
  expect(page.querySelector('[data-slot="first-work"]')).toBeNull();
  expect(page.querySelector("button")?.textContent).toContain("Retry");
  retry = true;
  await dom.click(page.querySelector("button"));
  expect(page.querySelector('[data-slot="first-work"] a[href="/"]')).not.toBeNull();
  expect(page.querySelector('[data-slot="first-work"] a[href="/drama"]')).not.toBeNull();
});
