import type { ModelInfo, ParamField, ParamOption } from "@/api/model/type";
import { effectiveValue } from "@/utils/tasks/capabilities";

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

/** 只有完整的像素枚举才拆分展示；混有 auto 或自定义选项时保留原生字段。 */
export function imageSizes(values: ParamOption[]) {
  const sizes: { value: ParamOption; ratio: string; resolution: string; pixels: string }[] = [];
  for (const value of values) {
    const match = String(value).match(/^(\d+)\s*[x×]\s*(\d+)$/i);
    if (!match) return [];
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || !width || !height)
      return [];
    let divisor = width;
    let remainder = height;
    while (remainder) {
      const next = divisor % remainder;
      divisor = remainder;
      remainder = next;
    }
    const ratio = width / divisor + ":" + height / divisor;
    const pixels = width + "×" + height;
    const resolution = knownSizes[pixels] ?? pixels;
    sizes.push({ ratio, resolution, pixels, value });
  }
  return sizes;
}

/** 兼容项目已发布的尺寸命名。其它尺寸直接显示像素，避免猜测清晰度。 */
const knownSizes: Record<string, string> = {
  "1024×1024": "1K",
  "1536×1024": "1K",
  "1024×1536": "1K",
  "2048×2048": "2K",
  "4096×4096": "4K",
  "3840×2160": "4K",
  "2160×3840": "4K",
};
