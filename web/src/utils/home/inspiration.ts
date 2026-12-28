import type { ShowcaseDto } from "@/api/showcase/type";

/** 内置分镜使用项目自有的风格样图，动镜提示词对应画面的起始帧。 */
export const exampleIdeas = [
  { file: "anime_90s", kind: "video", key: "tram" },
  { file: "ink_wash", kind: "image", key: "mist" },
  { file: "clay_stop_motion", kind: "video", key: "coffee" },
  { file: "real_city_film", kind: "image", key: "street" },
  { file: "wuxia_film", kind: "video", key: "inn" },
  { file: "chinese_anime", kind: "image", key: "bridge" },
] as const;

export function publicIdeas(data: ShowcaseDto | null) {
  if (!data?.settings.showOnLogin) return [];
  return data.items.filter((item) => item.videoUrl?.trim() && item.prompt?.trim());
}

/** 草稿沿用当前模型，空白创作框才匹配原作的公开模型名称。 */
export function selectModel<T extends { key: string; label: string }>(
  models: T[],
  currentKey: string | undefined,
  sourceLabel: string,
  hasDraft: boolean,
): T | undefined {
  const original =
    !hasDraft && sourceLabel ? models.find((model) => model.label === sourceLabel) : undefined;
  return original ?? models.find((model) => model.key === currentKey) ?? models[0];
}
