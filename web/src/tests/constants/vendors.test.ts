import { describe, expect, test } from "bun:test";

import { VENDORS, vendorOf, modelVendor } from "@/constants/vendors";
import { readModelStrings } from "@/utils/admin/model-body";

describe("vendorOf：厂商 slug -> 清单项", () => {
  test("清单里的 slug 返回名称与 logo 组件", () => {
    const kling = vendorOf("kling");
    expect(kling?.name).toBe("可灵");
    expect(kling?.Icon).toBeDefined();
  });

  test("空、undefined、清单外、原型链上的名字都当作没选", () => {
    expect(vendorOf("")).toBeUndefined();
    expect(vendorOf(undefined)).toBeUndefined();
    expect(vendorOf("no-such-vendor")).toBeUndefined();
    expect(vendorOf("constructor")).toBeUndefined();
  });

  test("slug 都符合后端 vendor 的格式", () => {
    for (const slug of Object.keys(VENDORS)) expect(slug).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
  });
});

describe("readModelStrings：读正文里的字符串数组", () => {
  test("缺失、不是数组返回空数组，非字符串元素被丢弃", () => {
    expect(readModelStrings({}, "tags")).toEqual([]);
    expect(readModelStrings({ tags: "x" }, "tags")).toEqual([]);
    expect(readModelStrings(null, "tags")).toEqual([]);
    expect(readModelStrings({ tags: ["推荐", 1, null, "带音轨"] }, "tags")).toEqual([
      "推荐",
      "带音轨",
    ]);
  });
});

test("首页按品牌、标识和系列补全不同供应商图标，尊重显式厂商", () => {
  for (const [name, slug] of [
    ["gpt-image-2.6", "openai"],
    ["openai/gpt-image-2", "openai"],
    ["Muse Video 2", "muse"],
    ["muse-image", "muse"],
    ["Nano Banana Pro", "nanobanana"],
    ["veo-3.1", "google"],
    ["seedance-2-0", "jimeng"],
    ["doubao-seedream-5", "jimeng"],
    ["可灵 3.0", "kling"],
    ["flux.2-pro", "flux"],
    ["wan2.2-t2v", "qwen"],
    ["Kling-v3", "kling"],
    ["Recraft V4", "recraft"],
    ["midjourney-v7", "midjourney"],
    ["Sora 2", "sora"],
    ["Hailuo 2", "hailuo"],
    ["Adobe Firefly Image 5", "firefly"],
    ["Stable Diffusion XL", "stability"],
    ["grok-imagine", "grok"],
    ["Runway Gen-4", "runway"],
    ["Qwen-Image", "qwen"],
    ["ElevenLabs", "elevenlabs"],
    ["Suno v5", "suno"],
    ["claude-sonnet", "claude"],
    ["imagen-4", "google"],
    ["glm-4", "zhipu"],
    ["LTX-2", "lightricks"],
    ["pixverse-v6", "pixverse"],
    ["vidu-q3", "vidu"],
  ]) {
    expect(modelVendor({ label: name, key: "internal" })).toBe(slug);
    expect(vendorOf(slug)?.Icon).toBeDefined();
  }
  expect(modelVendor({ vendor: "Google", label: "Nano Banana 2", key: "nano-banana-2" })).toBe(
    "google",
  );
  expect(modelVendor({ key: "unknown", label: "Museum" })).toBeUndefined();
  expect(vendorOf("constructor")).toBeUndefined();
});
