import { expect, test } from "bun:test";
import { exampleIdeas, publicIdeas, selectModel } from "@/utils/home/inspiration";

test("创作示例独立于公开作品，关闭展示或没有作品时不显示旧数据", () => {
  expect(new Set(exampleIdeas.map((item) => item.file)).size).toBe(6);
  expect(new Set(exampleIdeas.map((item) => item.kind))).toEqual(new Set(["image", "video"]));
  const item = {
    id: "1",
    videoUrl: "/files/clip.mp4",
    posterUrl: null,
    prompt: "纸船",
    modelLabel: "Film",
    startSec: 0,
    width: 1280,
    height: 720,
    byteSize: null,
  };
  const settings = { showOnLogin: false, clipSeconds: 5, posterOnSaveData: true };
  expect(publicIdeas(null)).toEqual([]);
  expect(publicIdeas({ settings, items: [item] })).toEqual([]);
  const items = [item, { ...item, id: "2", prompt: " " }, { ...item, id: "3", videoUrl: "" }];
  expect(publicIdeas({ settings: { ...settings, showOnLogin: true }, items })).toEqual([item]);
});

test("同款优先匹配原模型，保留已有草稿的模型，并为已下架的模型选取有效候选", () => {
  const models = [
    { key: "current", label: "Image" },
    { key: "original", label: "Film" },
  ];
  expect(selectModel(models, "current", "Film", false)).toBe(models[1]);
  expect(selectModel(models, "current", "Film", true)).toBe(models[0]);
  expect(selectModel(models, "removed", "Gone", false)).toBe(models[0]);
  expect(selectModel([], undefined, "Film", false)).toBeUndefined();
});
