import { ApiError } from "@/utils/requests/request";
import service from "@/utils/requests/service";
import type { GenerateKind } from "@/api/conversation/type";
import type { ModelInfo, Pricing } from "./type";

/**
 * 获取模型清单；后端缺失的 capabilities 子项补成空值，下游可以放心遍历
 * @param kind 模型类型
 * @returns 模型列表
 */
export const getModels = async (kind: string): Promise<ModelInfo[]> => {
  const list = await service.get<ModelInfo[] | null>("/models", { kind });
  return (list ?? []).map((item) => ({
    ...item,
    capabilities: {
      ...item.capabilities,
      refs: item.capabilities?.refs ?? {
        image: { on: false, max: 0, max_mb: 0 },
        video: { on: false, max: 0, max_mb: 0 },
        audio: { on: false, max: 0, max_mb: 0 },
      },
      prompt: item.capabilities?.prompt ?? { max_length: 20000 },
    },
  }));
};

type PreviewPrices = Partial<Record<GenerateKind, Pricing>>;

/** 旧版 Kule 尚无公开报价路径，使用本次发布时核对的默认单价。 */
const legacyPreviewPrices: PreviewPrices = {
  image: { billing: "per_call", unit: 1 },
  video: { billing: "per_second", per_second: 1 },
};

/** 访客只读默认模型的公开售价。服务端主动下架、请求超时和失败均不覆盖成旧价格。 */
export async function getPreviewPrices(signal: AbortSignal): Promise<PreviewPrices> {
  try {
    const prices = await service.get<PreviewPrices>("/preview-prices", undefined, {
      signal,
      silent: true,
    });
    return prices ?? {};
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return legacyPreviewPrices;
    throw error;
  }
}
