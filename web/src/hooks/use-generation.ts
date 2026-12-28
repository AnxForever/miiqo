import { useEffect, useMemo } from "react";
import type { SubmitTarget } from "@/api/conversation/type";
import { composerModel } from "@/utils/home/inspiration";
import { useComposerRefs } from "@/hooks/use-composer-refs";
import { useConversationSubmit } from "@/hooks/use-conversation-submit";
import { useComposerModels } from "@/hooks/use-models";
import { useComposerStore } from "@/store/composer";
import { useCreditsStore } from "@/store/credits";
import { switchModelParams } from "@/utils/tasks/capabilities";
import { evaluateSend } from "@/utils/conversation/submission";

/** 生成框和示例共用当前模式的可选模型以及正文长度上限。 */
export function useComposerModel() {
  const mode = useComposerStore((state) => state.mode);
  const modelKey = useComposerStore((state) => state.modelByMode[state.mode]);
  const { models, status, reload } = useComposerModels(mode);
  const model = composerModel(models, mode, modelKey);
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
  const { mode, models, status, reload, model, promptLimit } = useComposerModel();
  const text = useComposerStore((state) => state.text);
  const refs = useComposerStore((state) => state.refs);
  const sending = useComposerStore((state) => state.sending);
  const fillSeq = useComposerStore((state) => state.fillSeq);
  const paramsByModel = useComposerStore((state) => state.paramsByModel);
  const setMode = useComposerStore((state) => state.setMode);
  const setModel = useComposerStore((state) => state.setModel);
  const setParam = useComposerStore((state) => state.setParam);
  const setText = useComposerStore((state) => state.setText);
  const available = useCreditsStore((state) => (guest ? 0 : (state.credits?.available ?? null)));
  const refreshCredits = useCreditsStore((state) => state.refresh);

  const params = useMemo(() => {
    if (!model) return {};
    const saved = paramsByModel[model.key];
    return saved ? switchModelParams(model.capabilities, model.capabilities, saved).params : {};
  }, [model, paramsByModel]);
  const refTools = useComposerRefs(model, guest);
  const { submit } = useConversationSubmit(target);

  const state = useMemo(
    () => evaluateSend({ model, text, params, refs, available, sending }),
    [model, text, params, refs, available, sending],
  );
  /** 余额没拿到时拉一次：发送前要知道够不够 */
  useEffect(() => {
    if (!guest && available === null) void refreshCredits();
  }, [available, refreshCredits, guest]);

  /** 访客切回标签页时同步上下架和报价，已选择的参数由同一份草稿保留。 */
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void reload();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [reload]);

  const generate = () => {
    if (guest || !state.canSend || !model) return;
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
