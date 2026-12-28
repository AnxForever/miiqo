import { lazy, type ComponentType } from "react";
import type * as VendorIcons from "./vendor-icons";
import type { ModelInfo } from "@/api/model/type";
import { MuseMark, OpenAIMark } from "@/components/model-marks";

/** 常用品牌直接显示，其余厂商共用一个异步图标包。图标下载失败时保留厂商首字。 */
function vendorIcon(key: keyof typeof VendorIcons) {
  return lazy<Vendor["Icon"]>(async () => {
    try {
      const icons = await import("./vendor-icons");
      return { default: icons[key] };
    } catch {
      return { default: () => key[0] };
    }
  });
}

/** 一个厂商：slug 存进模型配置的 vendor 字段，Icon 是它的 logo 组件 */
export type Vendor = { name: string; Icon: ComponentType<{ size?: string | number }> };

/**
 * 内置厂商清单：slug -> 名称与 logo。
 * 扩展图标在 vendor-icons.ts 中导出。
 * 有彩色版的用 Color，只有单色版的用 Mono。
 */
export const VENDORS: Record<string, Vendor> = {
  kling: { name: "可灵", Icon: vendorIcon("Kling") }, // i18n-ignore: 厂商品牌名
  jimeng: { name: "即梦", Icon: vendorIcon("Jimeng") }, // i18n-ignore: 厂商品牌名
  doubao: { name: "豆包", Icon: vendorIcon("Doubao") }, // i18n-ignore: 厂商品牌名
  hailuo: { name: "海螺", Icon: vendorIcon("Hailuo") }, // i18n-ignore: 厂商品牌名
  vidu: { name: "Vidu", Icon: vendorIcon("Vidu") },
  runway: { name: "Runway", Icon: vendorIcon("Runway") },
  luma: { name: "Luma", Icon: vendorIcon("Luma") },
  pika: { name: "Pika", Icon: vendorIcon("Pika") },
  pixverse: { name: "PixVerse", Icon: vendorIcon("PixVerse") },
  sora: { name: "Sora", Icon: vendorIcon("Sora") },
  midjourney: { name: "Midjourney", Icon: vendorIcon("Midjourney") },
  flux: { name: "Flux", Icon: vendorIcon("Flux") },
  stability: { name: "Stability AI", Icon: vendorIcon("Stability") },
  ideogram: { name: "Ideogram", Icon: vendorIcon("Ideogram") },
  recraft: { name: "Recraft", Icon: vendorIcon("Recraft") },
  nanobanana: { name: "Nano Banana", Icon: vendorIcon("NanoBanana") },
  openai: { name: "OpenAI", Icon: OpenAIMark },
  muse: { name: "Muse", Icon: MuseMark },
  google: { name: "Google", Icon: vendorIcon("Google") },
  firefly: { name: "Adobe Firefly", Icon: vendorIcon("AdobeFirefly") },
  bfl: { name: "Black Forest Labs", Icon: vendorIcon("Bfl") },
  anthropic: { name: "Anthropic", Icon: vendorIcon("Anthropic") },
  xai: { name: "xAI", Icon: vendorIcon("XAI") },
  krea: { name: "Krea", Icon: vendorIcon("Krea") },
  lightricks: { name: "Lightricks", Icon: vendorIcon("Lightricks") },
  "fish-audio": { name: "Fish Audio", Icon: vendorIcon("FishAudio") },
  claude: { name: "Claude", Icon: vendorIcon("Claude") },
  gemini: { name: "Gemini", Icon: vendorIcon("Gemini") },
  deepseek: { name: "DeepSeek", Icon: vendorIcon("DeepSeek") },
  qwen: { name: "通义千问", Icon: vendorIcon("Qwen") }, // i18n-ignore: 厂商品牌名
  kimi: { name: "Kimi", Icon: vendorIcon("Kimi") },
  zhipu: { name: "智谱", Icon: vendorIcon("Zhipu") }, // i18n-ignore: 厂商品牌名
  minimax: { name: "MiniMax", Icon: vendorIcon("Minimax") },
  hunyuan: { name: "混元", Icon: vendorIcon("Hunyuan") }, // i18n-ignore: 厂商品牌名
  wenxin: { name: "文心", Icon: vendorIcon("Wenxin") }, // i18n-ignore: 厂商品牌名
  spark: { name: "讯飞星火", Icon: vendorIcon("Spark") }, // i18n-ignore: 厂商品牌名
  grok: { name: "Grok", Icon: vendorIcon("Grok") },
  mistral: { name: "Mistral", Icon: vendorIcon("Mistral") },
  meta: { name: "Meta", Icon: vendorIcon("Meta") },
  suno: { name: "Suno", Icon: vendorIcon("Suno") },
  elevenlabs: { name: "ElevenLabs", Icon: vendorIcon("ElevenLabs") },
  volcengine: { name: "火山引擎", Icon: vendorIcon("Volcengine") }, // i18n-ignore: 厂商品牌名
  bytedance: { name: "字节跳动", Icon: vendorIcon("ByteDance") }, // i18n-ignore: 厂商品牌名
  alibaba: { name: "阿里巴巴", Icon: vendorIcon("Alibaba") }, // i18n-ignore: 厂商品牌名
  tencent: { name: "腾讯", Icon: vendorIcon("Tencent") }, // i18n-ignore: 厂商品牌名
  baidu: { name: "百度", Icon: vendorIcon("Baidu") }, // i18n-ignore: 厂商品牌名
  newapi: { name: "New API", Icon: vendorIcon("NewAPI") },
  openrouter: { name: "OpenRouter", Icon: vendorIcon("OpenRouter") },
  comfyui: { name: "ComfyUI", Icon: vendorIcon("ComfyUI") },
};

/** 部分上游把模型系列名用作厂商标识。 */
const aliases: Record<string, string> = {
  "gpt-image": "openai",
  chatgpt: "openai",
  "nano-banana": "nanobanana",
  "muse-image": "muse",
  "muse-video": "muse",
  "muse-ai": "muse",
  "google-deepmind": "google",
  veo: "google",
  imagen: "google",
  "black-forest-labs": "bfl",
  "adobe-firefly": "firefly",
  "stable-diffusion": "stability",
  "stability-ai": "stability",
  "kling-ai": "kling",
  seedance: "jimeng",
  seedream: "jimeng",
  wan: "qwen",
  wanx: "qwen",
  ltx: "lightricks",
  glm: "zhipu",
  "minimax-ai": "minimax",
  "eleven-labs": "elevenlabs",
  "x-ai": "xai",
};

function vendorSlug(value?: string) {
  const slug = value
    ?.trim()
    .toLowerCase()
    .replace(/[ _.]+/g, "-");
  if (!slug) return;
  if (Object.hasOwn(VENDORS, slug)) return slug;
  if (Object.hasOwn(aliases, slug)) return aliases[slug];
}

/** 厂商设置优先，兼容旧模型缺失 vendor、渠道前缀和带版本号的型号。 */
export function modelVendor(model: Pick<ModelInfo, "key" | "label" | "vendor">) {
  const override = vendorSlug(model.vendor);
  if (override) return override;
  for (const source of [model.key, model.label]) {
    const id = source
      .toLowerCase()
      .trim()
      .replace(/[ _./:]+/g, "-");
    const brand = knownBrands.find(([pattern]) => pattern.test(id));
    if (brand) return brand[1];
    const slug = vendorSlug(id.split("-")[0]);
    if (slug) return slug;
    const local = Object.entries(VENDORS).find(
      ([, entry]) => /\p{Script=Han}/u.test(entry.name) && source.startsWith(entry.name),
    );
    if (local) return local[0];
  }
}

/** 限定品牌词边界，避免把 Museum 识别为 Muse。 */
const knownBrands: [RegExp, string][] = [
  [/(?:^|-)(?:gpt-image|chatgpt-image|dall-e|gpt)(?:-|$)/, "openai"],
  [/(?:^|-)muse(?:-image|-video)?(?:-|$)/, "muse"],
  [/(?:^|-)(?:nano-?banana|gemini-[\d-]+(?:pro|flash)-image)(?:-|$)/, "nanobanana"],
  [/(?:^|-)(?:veo|imagen)(?:-|\d|$)/, "google"],
  [/(?:^|-)(?:seedance|seedream|seededit|jimeng)(?:-|\d|$)/, "jimeng"],
  [/(?:^|-)(?:wanx?|qwen)(?:-|\d|$)/, "qwen"],
  [/(?:^|-)(?:stable-diffusion|sdxl|sd3)(?:-|$)/, "stability"],
  [/(?:^|-)firefly(?:-|$)/, "firefly"],
  [/(?:^|-)kling(?:ai)?(?:-|\d|$)/, "kling"],
  [/(?:^|-)flux(?:-|\d|$)/, "flux"],
  [/(?:^|-)ltx(?:-|v|$)/, "lightricks"],
  [/(?:^|-)fish-audio(?:-|$)/, "fish-audio"],
  [/(?:^|-)claude(?:-|$)/, "claude"],
  [/(?:^|-)grok(?:-|$)/, "grok"],
];

/** 按厂商标识取品牌图标，未知厂商由调用方处理。 */
export function vendorOf(slug: string | undefined): Vendor | undefined {
  const key = vendorSlug(slug);
  return key ? VENDORS[key] : undefined;
}
