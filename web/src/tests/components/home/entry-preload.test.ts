import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import catalog from "@/content/public-prompts.json";

/** 在无网络的页面环境执行真实入口脚本。 */
function requests(width: number, path = "/", stored: Record<string, string> = {}, height = 850) {
  const html = readFileSync(new URL("../../../../index.html", import.meta.url), "utf8");
  const script = html.match(/<script id="miiqo-home-preload">([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error("Home preload script missing");
  const links: { href: string; as: string }[] = [];
  const images = Object.fromEntries(
    catalog.items.map(({ id, image }) => [id, "/assets/" + image + ".webp"]),
  );
  const assets = JSON.stringify({
    base: "/",
    api: "/api/v1",
    images: { ...images, "miiqo-sky": "/sky.webp" },
  });
  runInNewContext(script, {
    URL,
    URLSearchParams,
    location: new URL(path, "https://example.test"),
    innerWidth: width,
    innerHeight: height,
    localStorage: { getItem: (key: string) => stored[key] ?? null },
    document: {
      currentScript: { dataset: { assets } },
      head: { append: (el: { href: string; as: string }) => links.push(el) },
      createElement: () => ({}),
    },
  });
  return links.map((link) => link.href);
}

test("首屏只预取瀑布流各列第一张缩略图，短屏、登录页与工作区不抢图", () => {
  for (const [width, indexes] of [
    [390, [0, 11]],
    [1024, [0, 7, 14]],
    [1440, [0, 5, 11, 16]],
  ] as const) {
    const covers = requests(width).filter((url) => url.startsWith("/assets/"));
    expect(covers).toEqual(indexes.map((i) => "/assets/" + catalog.items[i].image + ".webp"));
  }
  expect(requests(1440, "/", {}, 420).some((url) => url.startsWith("/assets/"))).toBe(false);
  for (const path of [
    "/login",
    "/?tab=register",
    "/?create=drama",
    "/canvas/123",
    "/profile",
    "/admin",
  ])
    expect(requests(1440, path)).toEqual([]);
});

test("仅游客按创作偏好预取公开清单，不预加载账号接口", () => {
  expect(
    requests(390, "/", { "vc.composer.prefs": JSON.stringify({ mode: "video" }) }).filter((url) =>
      url.startsWith("/api/"),
    ),
  ).toEqual(["/api/v1/auth/config", "/api/v1/preview-models?kind=video"]);
  expect(
    requests(390, "/", { video_design_token: "session" }).some((url) => url.startsWith("/api/")),
  ).toBe(false);
});
