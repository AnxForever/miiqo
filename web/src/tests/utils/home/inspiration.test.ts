import { expect, test } from "bun:test";
import { bestGPTImage, fillPrompt, composerModel, publicIdeas } from "@/utils/home/inspiration";

const muse = { kind: "image", key: "muse-image", label: "Muse Image 2" };
const basic = { kind: "image", key: "gpt-image-2", label: "GPT Image 2" };
const premium = { kind: "image", key: "gpt-image-2.6", label: "GPT Image 2.6" };
const models = [muse, basic, premium];

test("首页默认和同款选择最高可用 GPT Image，显式选择才覆盖首页默认值", () => {
  expect(bestGPTImage(models)).toBe(premium);
  expect(composerModel(models, "image", undefined)).toBe(premium);
  expect(composerModel(models, "image", basic.key)).toBe(basic);
  expect(composerModel(models, "image", "removed")).toBe(premium);
  expect(bestGPTImage([...models, { ...basic, key: "gpt-image-2.10" }])?.key).toBe(
    "gpt-image-2.10",
  );
  expect(composerModel([muse, basic], "image", premium.key)).toBe(basic);
});

test("同款没有 GPT 时停止，不使用待报价模型或自动改用 Muse，视频保留原有规则", () => {
  const video = { kind: "video", key: "muse-video", label: "Muse Video 2" };
  expect(bestGPTImage([muse, video])).toBeUndefined();
  expect(bestGPTImage([{ ...premium, pricing: { pending: true } }, muse])).toBeUndefined();
  expect(bestGPTImage([{ ...muse, label: "GPT Image 2.6" }])).toBeUndefined();
  expect(composerModel([muse], "image", premium.key)).toBeUndefined();
  expect(composerModel([video], "video", undefined)).toBe(video);
});

test("关闭公开展示时隐藏视频，缺少提示词或地址的内容不会进入同款列表", () => {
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

test("更换主题后保留其余原文、重复署名和字面美元符号，切换语言后可恢复原作", () => {
  const fields = [
    { key: "name", zh: "Margot", en: "Margot" },
    { key: "place", zh: "江南", en: "Jiangnan" },
  ];
  const template = "{{name}} · {{name|upper}} · {{place}}";
  expect(fillPrompt(template, fields, "zh", {})).toBe("Margot · MARGOT · 江南");
  expect(fillPrompt(template, fields, "en", { name: "Kit $&" })).toBe("Kit $& · KIT $& · Jiangnan");
  expect(fillPrompt(template, fields, "zh", { name: "{{place}}", place: "小院" })).toBe(
    "{{place}} · {{PLACE}} · 小院",
  );
  expect(fillPrompt(template, fields, "en", {})).toBe("Margot · MARGOT · Jiangnan");
});
