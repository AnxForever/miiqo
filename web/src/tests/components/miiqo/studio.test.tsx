import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { poseAt } from "@/components/miiqo/art";
import { getParamChoices, parseRatio, imageSizes } from "@/components/miiqo/options";
import { modelFamilies } from "@/components/miiqo/model-families";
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

test("尺寸保留原始枚举，画幅和清晰度由同一组合法像素得出", () => {
  const sizes = imageSizes([
    "1024x1024",
    "1536x1024",
    "1024x1536",
    "2048x2048",
    "4096x4096",
    "3840x2160",
    "2160x3840",
  ]);
  expect(sizes.map((s) => [s.ratio, s.resolution])).toEqual([
    ["1:1", "1K"],
    ["3:2", "1K"],
    ["2:3", "1K"],
    ["1:1", "2K"],
    ["1:1", "4K"],
    ["16:9", "4K"],
    ["9:16", "4K"],
  ]);
  expect(sizes[5].value).toBe("3840x2160");
  expect(imageSizes(["1024x1024", "auto"])).toEqual([]);
  expect(imageSizes(["1234x730"])[0].resolution).toBe("1234×730");
});
test("模型按系列归组，保留后台顺序，新型号与未知厂商都可以选", () => {
  const model = (key: string, label: string): ModelInfo => ({
    key,
    label,
    kind: "image",
    pricing: { billing: "per_call", unit: 1 },
    capabilities: defaultCapabilities("image"),
  });
  const items = [
    model("gpt-image-2", "GPT Image 2"),
    model("muse-image", "Muse Image 2"),
    model("gpt-image-2.6", "GPT Image 2.6"),
    model("future", "Future"),
    model("unknown", "Future"),
  ];
  const groups = modelFamilies(items);
  expect(groups.map((g) => g.label)).toEqual(["GPT Image", "Muse Image", "Future", "Future"]);
  expect(groups[0].models.map((m) => m.key)).toEqual(["gpt-image-2", "gpt-image-2.6"]);
  expect(groups[0].vendor).toBe("openai");
  expect(groups[1].vendor).toBe("muse");
  expect(groups[2].id).not.toBe(groups[3].id);
});
