import type { ShowcaseDto } from "@/api/showcase/type";

type Model = { key: string; kind: string; pricing?: { pending?: boolean } };
const gptVersion = /^(?:openai\/)?gpt-image-(\d+(?:\.\d+)*)$/i;
const versions = new Intl.Collator("en", { numeric: true });

/** 按已发布的模型 key 比较版本号，避免展示名称、服务端排序或待定报价改变选型。 */
export function bestGPTImage<T extends Model>(models: T[]): T | undefined {
  let best: T | undefined;
  let version = "";
  for (const model of models) {
    if (model.kind !== "image" || model.pricing?.pending) continue;
    const candidate = gptVersion.exec(model.key)?.[1];
    if (candidate && versions.compare(candidate, version) > 0) {
      best = model;
      version = candidate;
    }
  }
  return best;
}

/** 生成框和参考素材共用一个选择结果，保留手动选型。已选的 GPT 下架后只在同系列内回退。 */
export function composerModel<T extends Model>(
  models: T[],
  mode: string,
  saved?: string,
): T | undefined {
  const explicit = models.find((model) => model.key === saved);
  if (explicit && !explicit.pricing?.pending) return explicit;
  if (mode !== "image") return models[0];
  const best = bestGPTImage(models);
  if (best || (saved && gptVersion.test(saved))) return best;
  return models.find((model) => !model.pricing?.pending && !/^muse-image/i.test(model.key));
}

export function publicIdeas(data: ShowcaseDto | null) {
  if (!data?.settings.showOnLogin) return [];
  return data.items.filter((item) => item.videoUrl?.trim() && item.prompt?.trim());
}

type Slot = { key: string; zh: string; en: string };

/** 只替换原始模板中的占位符，用户写的内容原样保留。 */
export function fillPrompt(
  template: string,
  fields: Slot[],
  language: "zh" | "en",
  edits: Record<string, string>,
): string {
  return template.replace(/\{\{(\w+)(\|upper)?\}\}/g, (token, key: string, upper?: string) => {
    const field = fields.find((item) => item.key === key);
    if (!field) return token;
    const value = edits[key] ?? field[language];
    return upper ? value.toUpperCase() : value;
  });
}
