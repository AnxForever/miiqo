import { useEffect, useMemo } from "react";
import type { SubmitTarget } from "@/api/conversation/type";
import { useComposerRefs } from "@/hooks/use-composer-refs";
import { useConversationSubmit } from "@/hooks/use-conversation-submit";
import { useRemoteModels } from "@/hooks/use-models";
import { useComposerStore } from "@/store/composer";
import { useCreditsStore } from "@/store/credits";
import { evaluateSend } from "@/utils/conversation/submission";

/** 生成框和示例共用当前模式的可选模型以及正文长度上限。 */
export function useComposerModel(guest = false) {
  const mode = useComposerStore((state) => state.mode);
  const modelKey = useComposerStore((state) => state.modelByMode[state.mode]);
  const { models, status, reload } = useRemoteModels(mode, !guest);
  const model = guest ? undefined : (models.find((item) => item.key === modelKey) ?? models[0]);
  return {
    mode,
    models,
    status,
    reload,
    model,
    promptLimit: model?.capabilities.prompt.max_length || 4000,
  };
}

/** 首页和对话栏共用同一套模型选择、参考素材、预算与提交规则。游客只在浏览器里编辑草稿。 */
export function useGeneration(target: SubmitTarget, guest = false) {
  const { mode, models, status, reload, model, promptLimit } = useComposerModel(guest);
  const text = useComposerStore((state) => state.text);
  const refs = useComposerStore((state) => state.refs);
  const sending = useComposerStore((state) => state.sending);
  const fillSeq = useComposerStore((state) => state.fillSeq);
  const paramsByModel = useComposerStore((state) => state.paramsByModel);
  const setMode = useComposerStore((state) => state.setMode);
  const setModel = useComposerStore((state) => state.setModel);
  const setParam = useComposerStore((state) => state.setParam);
  const setText = useComposerStore((state) => state.setText);
  const available = useCreditsStore((state) => state.credits?.available ?? null);
  const refreshCredits = useCreditsStore((state) => state.refresh);

  const params = useMemo(
    () => (model ? (paramsByModel[model.key] ?? {}) : {}),
    [model, paramsByModel],
  );
  const refTools = useComposerRefs(model);
  const { submit } = useConversationSubmit(target);

  const state = useMemo(
    () => evaluateSend({ model, text, params, refs, available, sending }),
    [model, text, params, refs, available, sending],
  );
  /** 余额没拿到时拉一次：发送前要知道够不够 */
  useEffect(() => {
    if (!guest && available === null) void refreshCredits();
  }, [available, refreshCredits, guest]);

  const generate = () => {
    if (!state.canSend || !model) return;
    void submit({ kind: mode, modelId: model.key, prompt: text.trim(), send: state });
  };
  return {
    mode,
    text,
    refs,
    sending,
    fillSeq,
    setMode,
    setText,
    setModel,
    setParam,
    available,
    models,
    status,
    reload,
    model,
    promptLimit,
    params,
    refTools,
    state,
    generate,
  };
}
