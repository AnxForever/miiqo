import type { ComponentType } from "react";
import type { ModelInfo } from "@/api/model/type";
import { MuseMark, OpenAIMark } from "@/components/model-marks";
import AdobeFirefly from "@lobehub/icons/es/AdobeFirefly/components/Color";
import Anthropic from "@lobehub/icons/es/Anthropic/components/Mono";
import Bfl from "@lobehub/icons/es/Bfl/components/Mono";
import Google from "@lobehub/icons/es/Google/components/Color";
import Krea from "@lobehub/icons/es/Krea/components/Mono";
import Lightricks from "@lobehub/icons/es/Lightricks/components/Mono";
import XAI from "@lobehub/icons/es/XAI/components/Mono";
import FishAudio from "@lobehub/icons/es/FishAudio/components/Mono";
import Alibaba from "@lobehub/icons/es/Alibaba/components/Color";
import Baidu from "@lobehub/icons/es/Baidu/components/Color";
import ByteDance from "@lobehub/icons/es/ByteDance/components/Color";
import Claude from "@lobehub/icons/es/Claude/components/Color";
import ComfyUI from "@lobehub/icons/es/ComfyUI/components/Color";
import DeepSeek from "@lobehub/icons/es/DeepSeek/components/Color";
import Doubao from "@lobehub/icons/es/Doubao/components/Color";
import ElevenLabs from "@lobehub/icons/es/ElevenLabs/components/Mono";
import Flux from "@lobehub/icons/es/Flux/components/Mono";
import Gemini from "@lobehub/icons/es/Gemini/components/Color";
import Grok from "@lobehub/icons/es/Grok/components/Mono";
import Hailuo from "@lobehub/icons/es/Hailuo/components/Color";
import Hunyuan from "@lobehub/icons/es/Hunyuan/components/Color";
import Ideogram from "@lobehub/icons/es/Ideogram/components/Mono";
import Jimeng from "@lobehub/icons/es/Jimeng/components/Color";
import Kimi from "@lobehub/icons/es/Kimi/components/Color";
import Kling from "@lobehub/icons/es/Kling/components/Color";
import Luma from "@lobehub/icons/es/Luma/components/Color";
import Meta from "@lobehub/icons/es/Meta/components/Color";
import Midjourney from "@lobehub/icons/es/Midjourney/components/Mono";
import Minimax from "@lobehub/icons/es/Minimax/components/Color";
import Mistral from "@lobehub/icons/es/Mistral/components/Color";
import NanoBanana from "@lobehub/icons/es/NanoBanana/components/Color";
import NewAPI from "@lobehub/icons/es/NewAPI/components/Color";
import OpenRouter from "@lobehub/icons/es/OpenRouter/components/Color";
import Pika from "@lobehub/icons/es/Pika/components/Mono";
import PixVerse from "@lobehub/icons/es/PixVerse/components/Color";
import Qwen from "@lobehub/icons/es/Qwen/components/Color";
import Recraft from "@lobehub/icons/es/Recraft/components/Mono";
import Runway from "@lobehub/icons/es/Runway/components/Mono";
import Sora from "@lobehub/icons/es/Sora/components/Color";
import Spark from "@lobehub/icons/es/Spark/components/Color";
import Stability from "@lobehub/icons/es/Stability/components/Color";
import Suno from "@lobehub/icons/es/Suno/components/Mono";
import Tencent from "@lobehub/icons/es/Tencent/components/Color";
import Vidu from "@lobehub/icons/es/Vidu/components/Color";
import Volcengine from "@lobehub/icons/es/Volcengine/components/Color";
import Wenxin from "@lobehub/icons/es/Wenxin/components/Color";
import Zhipu from "@lobehub/icons/es/Zhipu/components/Color";

/** 一个厂商：slug 存进模型配置的 vendor 字段，Icon 是它的 logo 组件 */
export type Vendor = { name: string; Icon: ComponentType<{ size?: string | number }> };

/**
 * 内置厂商清单：slug -> 名称与 logo。
 * 只深引入每个厂商的 Color / Mono 组件（不走厂商目录的 index，它会连带引入 antd），新增厂商在这里加一行。
 * 有彩色版的用 Color，只有单色版的用 Mono。
 */
export const VENDORS: Record<string, Vendor> = {
  kling: { name: "可灵", Icon: Kling }, // i18n-ignore: 厂商品牌名
  jimeng: { name: "即梦", Icon: Jimeng }, // i18n-ignore: 厂商品牌名
  doubao: { name: "豆包", Icon: Doubao }, // i18n-ignore: 厂商品牌名
  hailuo: { name: "海螺", Icon: Hailuo }, // i18n-ignore: 厂商品牌名
  vidu: { name: "Vidu", Icon: Vidu },
  runway: { name: "Runway", Icon: Runway },
  luma: { name: "Luma", Icon: Luma },
  pika: { name: "Pika", Icon: Pika },
  pixverse: { name: "PixVerse", Icon: PixVerse },
  sora: { name: "Sora", Icon: Sora },
  midjourney: { name: "Midjourney", Icon: Midjourney },
  flux: { name: "Flux", Icon: Flux },
  stability: { name: "Stability AI", Icon: Stability },
  ideogram: { name: "Ideogram", Icon: Ideogram },
  recraft: { name: "Recraft", Icon: Recraft },
  nanobanana: { name: "Nano Banana", Icon: NanoBanana },
  openai: { name: "OpenAI", Icon: OpenAIMark },
  muse: { name: "Muse", Icon: MuseMark },
  google: { name: "Google", Icon: Google },
  firefly: { name: "Adobe Firefly", Icon: AdobeFirefly },
  bfl: { name: "Black Forest Labs", Icon: Bfl },
  anthropic: { name: "Anthropic", Icon: Anthropic },
  xai: { name: "xAI", Icon: XAI },
  krea: { name: "Krea", Icon: Krea },
  lightricks: { name: "Lightricks", Icon: Lightricks },
  "fish-audio": { name: "Fish Audio", Icon: FishAudio },
  claude: { name: "Claude", Icon: Claude },
  gemini: { name: "Gemini", Icon: Gemini },
  deepseek: { name: "DeepSeek", Icon: DeepSeek },
  qwen: { name: "通义千问", Icon: Qwen }, // i18n-ignore: 厂商品牌名
  kimi: { name: "Kimi", Icon: Kimi },
  zhipu: { name: "智谱", Icon: Zhipu }, // i18n-ignore: 厂商品牌名
  minimax: { name: "MiniMax", Icon: Minimax },
  hunyuan: { name: "混元", Icon: Hunyuan }, // i18n-ignore: 厂商品牌名
  wenxin: { name: "文心", Icon: Wenxin }, // i18n-ignore: 厂商品牌名
  spark: { name: "讯飞星火", Icon: Spark }, // i18n-ignore: 厂商品牌名
  grok: { name: "Grok", Icon: Grok },
  mistral: { name: "Mistral", Icon: Mistral },
  meta: { name: "Meta", Icon: Meta },
  suno: { name: "Suno", Icon: Suno },
  elevenlabs: { name: "ElevenLabs", Icon: ElevenLabs },
  volcengine: { name: "火山引擎", Icon: Volcengine }, // i18n-ignore: 厂商品牌名
  bytedance: { name: "字节跳动", Icon: ByteDance }, // i18n-ignore: 厂商品牌名
  alibaba: { name: "阿里巴巴", Icon: Alibaba }, // i18n-ignore: 厂商品牌名
  tencent: { name: "腾讯", Icon: Tencent }, // i18n-ignore: 厂商品牌名
  baidu: { name: "百度", Icon: Baidu }, // i18n-ignore: 厂商品牌名
  newapi: { name: "New API", Icon: NewAPI },
  openrouter: { name: "OpenRouter", Icon: OpenRouter },
  comfyui: { name: "ComfyUI", Icon: ComfyUI },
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
