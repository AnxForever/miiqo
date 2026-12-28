import { useCallback, useEffect, useMemo } from "react";

import type { Capabilities, ModelInfo } from "@/api/model/type";
import {
  useComposerModelsStore,
  useModelsStore,
  watchModels,
  type ModelsEntry,
} from "@/store/models";
import type { ModelOption } from "@/types";
import { lowestUnit, priceLabel } from "@/utils/pricing/quote";

const EMPTY_ENTRY: ModelsEntry = { status: "idle", models: [], loadedAt: 0 };

/** 服务端模型 -> 输入框下拉认得的形状：key 就是节点里存的 model */
export const toModelOption = (info: ModelInfo): ModelOption => ({
  id: info.key,
  label: info.label,
  credits: lowestUnit(info.pricing),
  priceLabel: priceLabel(info.pricing),
  hint: info.hint,
  vendor: info.vendor,
  tags: info.tags,
});

/**
 * 读某种类的服务端模型清单（带缓存）。
 * status 让调用方分清「还在加载」「加载失败」和「加载成功但没有这个模型」——
 * 只有最后一种才该判定模型已下线。
 */
export function useRemoteModels(
  kind: string,
  enabled = true,
  operation?: Capabilities["audio_operation"],
) {
  return useModelList(useModelsStore, kind, enabled, operation);
}

/** 首页与对话使用相同的模型和拆单参数，两种登录状态都不拉取用户备案。 */
export function useComposerModels(kind: string) {
  return useModelList(useComposerModelsStore, kind, true);
}

function useModelList(
  useStore: typeof useModelsStore,
  kind: string,
  enabled: boolean,
  operation?: Capabilities["audio_operation"],
) {
  const entry = useStore((state) => state.byKind[kind]) ?? EMPTY_ENTRY;
  const load = useStore((state) => state.load);

  useEffect(() => {
    if (enabled) return watchModels(useStore, kind);
  }, [enabled, kind, useStore]);

  const reload = useCallback(() => load(kind, true), [kind, load]);
  const models = useMemo(
    () =>
      kind === "audio"
        ? entry.models.filter((model) => model.capabilities.audio_operation === operation)
        : entry.models,
    [entry.models, kind, operation],
  );
  const options = useMemo(() => models.map(toModelOption), [models]);

  return {
    status: entry.status,
    models,
    options,
    reload,
  };
}
