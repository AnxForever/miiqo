import type { ModelInfo } from "@/api/model/type";
import { modelVendor } from "@/constants/vendors";

/** 同一系列下按服务端顺序列出型号，菜单选中和计价始终使用具体的模型 key。 */
export type ModelFamily = {
  id: string;
  label: string;
  vendor?: string;
  models: ModelInfo[];
};

/** 只合并能可靠识别的系列。厂商相同的不同产品仍各有入口。 */
const families: [RegExp, string][] = [
  [/(?:^|\/)(?:chatgpt|gpt)[ _-]?image(?:[ _-]|\d|$)/i, "GPT Image"],
  [/(?:^|\/)muse[ _-]?image(?:[ _-]|\d|$)/i, "Muse Image"],
  [/(?:^|\/)muse[ _-]?video(?:[ _-]|\d|$)/i, "Muse Video"],
  [/nano[ _-]?banana|gemini-[\d.]+-(?:pro|flash)-image/i, "Nano Banana"],
  [/(?:^|[ /_-])seedream(?:[ _-]|\d|$)/i, "Seedream"],
  [/(?:^|[ /_-])seedance(?:[ _-]|\d|$)/i, "Seedance"],
  [/(?:^|\/)(?:google[ _-])?veo(?:[ _-]|\d|$)/i, "Veo"],
  [/(?:^|\/)imagen(?:[ _-]|\d|$)/i, "Imagen"],
  [/(?:^|\/)flux(?:[ ._-]|\d|$)/i, "FLUX"],
  [/(?:^|\/)sora(?:[ _-]|\d|$)/i, "Sora"],
  [/(?:^|\/)qwen[ _-]image(?:[ _-]|$)/i, "Qwen Image"],
  [/(?:^|\/)wanx?(?:[ _-]|\d|$)/i, "Wan"],
  [/(?:^|\/)kling(?:[ _-]|\d|$)/i, "Kling"],
  [/(?:^|\/)grok[ _-]imagine(?:[ _-]|$)/i, "Grok Imagine"],
  [/(?:^|\/)midjourney(?:[ _-]|$)/i, "Midjourney"],
];

export function modelFamilies(models: ModelInfo[]) {
  const groups = new Map<string, ModelFamily>();
  for (const model of models) {
    const family = families.find(
      ([pattern]) => pattern.test(model.key) || pattern.test(model.label),
    )?.[1];
    const vendor = modelVendor(model);
    const id = family ? "series:" + family : "model:" + model.key;
    const group: ModelFamily = groups.get(id) ?? {
      id,
      label: family ?? model.label,
      vendor,
      models: [],
    };
    group.models.push(model);
    groups.set(id, group);
  }
  return [...groups.values()];
}
