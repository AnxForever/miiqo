import type { ModelInfo, ParamField, ParamOption } from "@/api/model/type";
import type { GenerateKind } from "@/api/conversation/type";
import { effectiveValue, matchOption } from "@/utils/tasks/capabilities";

/** 只把后端允许的值做成快捷选项。连续区间和复杂参数仍可从完整面板设置。 */
export function getParamChoices(field?: ParamField): ParamOption[] {
  if (!field?.open) return [];
  if (field.type === "enum") return field.options ?? [];
  if (field.type !== "number" || field.min === undefined || field.max === undefined) return [];
  const step = field.step ?? 1;
  const count = Math.floor((field.max - field.min) / step) + 1;
  if (step <= 0 || count < 1 || count > 60) return [];
  const start = field.min;
  return Array.from({ length: count }, (_, i) => start + i * step);
}

export function parseRatio(value: unknown): number | undefined {
  const pair = String(value).match(/^(\d+)\s*[:x×]\s*(\d+)$/i);
  if (!pair || !Number(pair[1]) || !Number(pair[2])) return;
  const ratio = Number(pair[1]) / Number(pair[2]);
  return Number.isFinite(ratio) && ratio > 0 ? ratio : undefined;
}

/** 部分图像模型只提供尺寸枚举，提交时保留原始的宽高值。 */
export function ratioField(model?: ModelInfo) {
  const fields = model?.capabilities.params;
  return !fields?.aspect_ratio?.open &&
    getParamChoices(fields?.size).some((value) => parseRatio(value))
    ? "size"
    : "aspect_ratio";
}

export function paramValue(
  model: ModelInfo | undefined,
  params: Record<string, unknown>,
  key: string,
) {
  const field = model?.capabilities.params?.[key];
  return field ? effectiveValue(field, params, key) : undefined;
}

export type DraftSettings = { ratio: string; duration: number };
export const defaults: DraftSettings = { ratio: "16:9", duration: 5 };

/** 游客只保留当前标签页里主动选过的参数。登录后按模型能力匹配，保留用户先前的模型偏好。 */
const picked: Partial<Record<GenerateKind, Partial<DraftSettings>>> = {};
export function rememberChoice(mode: GenerateKind, choice: Partial<DraftSettings>) {
  picked[mode] = { ...picked[mode], ...choice };
}
export function draftSettings(mode: GenerateKind): DraftSettings {
  return { ...defaults, ...picked[mode] };
}
export function takeChoices(mode: GenerateKind, model: ModelInfo) {
  const choice = picked[mode];
  delete picked[mode];
  const out: Record<string, ParamOption> = {};
  if (!choice) return out;
  const fields = model.capabilities.params;
  const ratio = fields?.aspect_ratio;
  if (choice.ratio && ratio?.open) {
    const value = matchOption(ratio, choice.ratio);
    if (value !== undefined) out.aspect_ratio = value;
  } else if (choice.ratio && ratioField(model) === "size") {
    const desired = parseRatio(choice.ratio);
    const value = getParamChoices(fields?.size).find((option) => parseRatio(option) === desired);
    if (desired && value !== undefined) out.size = value;
  }
  if (choice.duration !== undefined && fields?.duration?.open) {
    const value = getParamChoices(fields.duration).find((item) => Number(item) === choice.duration);
    if (value !== undefined) out.duration = value;
  }
  return out;
}
