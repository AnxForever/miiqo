import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { poseAt } from "@/components/miiqo/art";
import {
  getParamChoices,
  parseRatio,
  rememberChoice,
  takeChoices,
} from "@/components/miiqo/options";
import { defaultCapabilities } from "@/utils/admin/model-template";
import type { ModelInfo } from "@/api/model/type";
import Home from "@/pages/home";

describe("米可创作入口", () => {
  test("两个 i 变成兔子，开场后收回到字标", () => {
    expect(poseAt(0).reveal).toBe(0);
    expect(poseAt(1.4).reveal).toBe(1);
    expect(poseAt(5.13).heartEyes).toBeGreaterThan(0.9);
    expect(poseAt(6.11).shades).toBeGreaterThan(0.9);
    expect(poseAt(10).reveal).toBe(0);
  });
  test("模型开放的时长与画幅按允许值呈现，枚举保留数字类型", () => {
    expect(
      getParamChoices({ type: "number", min: 4, max: 10, step: 2, open: true, label: "秒" }),
    ).toEqual([4, 6, 8, 10]);
    expect(
      getParamChoices({ type: "enum", options: [4, 7, "10"], open: true, label: "时长" }),
    ).toEqual([4, 7, "10"]);
    expect(
      getParamChoices({ type: "number", min: 1, max: 90, open: false, label: "时长" }),
    ).toEqual([]);
    expect(parseRatio("9:16")).toBeCloseTo(9 / 16);
    expect(parseRatio("1536x1024")).toBeCloseTo(1.5);
    expect(parseRatio("1:0")).toBeUndefined();
  });
  test("保留米可字标和四个创作入口，游客可写草稿，界面不展示原型工具", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <Home onLogin={() => {}} />
      </MemoryRouter>,
    );
    expect(html).toContain("miiqo");
    expect(html).toContain('aria-label="生成"');
    expect(html).not.toContain("登录后生成");
    expect(html).toContain("画布");
    expect(html).toContain("短剧");
    expect(html).toContain("营销");
    expect(html.match(/role="tab"/g)).toHaveLength(4);
    for (const text of [
      "模板预演",
      "模板预览",
      "重播动画",
      "复制标志",
      "只看品牌动画",
      "暂停动画",
      "灵感示例",
      "下一动作",
    ]) {
      expect(html).not.toContain(text);
    }

    expect(html).not.toContain("Muse Video 2");
  });
});

test("游客设置登录后只接收模型允许的值，第二次进入不覆盖个人偏好", () => {
  const model: ModelInfo = {
    key: "sample",
    label: "Demo",
    kind: "video",
    capabilities: defaultCapabilities("video"),
    pricing: { billing: "per_call", unit: 1 },
  };
  model.capabilities.params = {
    aspect_ratio: { type: "enum", open: true, options: ["9:16", "16:9"], label: "画幅" },
    duration: { type: "enum", open: true, options: ["5", "10"], label: "时长" },
  };
  rememberChoice("video", { ratio: "9:16", duration: 5 });
  expect(takeChoices("video", model)).toEqual({ aspect_ratio: "9:16", duration: "5" });
  expect(takeChoices("video", model)).toEqual({});
  rememberChoice("video", { ratio: "1:1", duration: 8 });
  expect(takeChoices("video", model)).toEqual({});
});

test("图片模型只提供 size 时按等比例匹配，不能擅自改变画幅", () => {
  const model: ModelInfo = {
    key: "still",
    label: "Still",
    kind: "image",
    pricing: { billing: "per_call", unit: 1 },
    capabilities: defaultCapabilities("image"),
  };
  model.capabilities.params = {
    size: { type: "enum", open: true, options: ["auto", "1024x1024", "1536x1024"], label: "尺寸" },
  };
  rememberChoice("image", { ratio: "1:1" });
  expect(takeChoices("image", model)).toEqual({ size: "1024x1024" });
  rememberChoice("image", { ratio: "16:9" });
  expect(takeChoices("image", model)).toEqual({});
});
