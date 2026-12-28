import { expect, test } from "bun:test";
import { visitorWorks, creatorPayload, putWork } from "@/utils/profile/creator";
import type { CreatorWork } from "@/api/creator/type";

const item: CreatorWork = {
  id: "work",
  assetId: "7",
  title: "海风",
  description: "日落",
  kind: "image",
  src: "/files/7",
  prompt: "仅作者可见",
  reveal: false,
  allowRemix: true,
  cover: false,
  public: true,
  featured: false,
};
test("只展示主动公开的作品，提示词关闭后取消同款权限", () => {
  const works = visitorWorks([item, { ...item, id: "private", public: false }]);
  expect(works).toHaveLength(1);
  expect(works[0].prompt).toBe("");
  expect(works[0].allowRemix).toBe(false);
  expect(item.prompt).toBe("仅作者可见");
});
test("只发送发布表单，保留资产编号和版本，不含本地地址与隐藏提示词", () => {
  const payload = creatorPayload({
    id: "id",
    name: "  凌晨  ",
    bio: "",
    showAvatar: false,
    public: false,
    revision: 2,
    works: [item],
  });
  expect(payload.revision).toBe(2);
  expect(payload.name).toBe("凌晨");
  expect(payload.works[0].asset_id).toBe("7");
  expect(JSON.stringify(payload)).not.toContain("/files");
  expect(JSON.stringify(payload)).not.toContain("仅作者可见");
  expect(payload.works[0].allow_remix).toBe(false);
});

test("封面只能选已公开的作品，更换封面后旧作品仍在", () => {
  const first = { ...item, cover: true };
  const next = { ...item, assetId: "8", cover: true };
  const moved = putWork([first], next);
  expect(moved.filter((w) => w.cover).map((w) => w.assetId)).toEqual(["8"]);
  expect(moved).toHaveLength(2);
  expect(putWork(moved, { ...next, public: false }).some((w) => w.cover)).toBe(false);
});
