import { useCallback, useEffect } from "react";
import { toast } from "sonner";

import { uploadAsset } from "@/api/asset";
import type { ModelInfo, RefKind } from "@/api/model/type";
import { composerModel } from "@/utils/home/inspiration";
import { useComposerStore } from "@/store/composer";
import type { ComposerRef } from "@/utils/conversation/submission";
import { useComposerModelsStore } from "@/store/models";
import {
  acceptableRefKinds,
  currentOp,
  opToAcceptSource,
  refKindOfFile,
  refUploadError,
} from "@/utils/tasks/capabilities";

/** 正在上传或上传失败的文件：重试要用到原文件，不进 store（File 不可序列化） */
const pendingFiles = new Map<string, File>();

/** 草稿跨页面保留。移除、换图、清空和重新编辑都以草稿里的引用为准释放本地资源。 */
useComposerStore.subscribe((state, previous) => {
  if (!pendingFiles.size || state.refs === previous.refs) return;
  for (const ref of previous.refs) {
    if (!pendingFiles.has(ref.id)) continue;
    const next = state.refs.find((item) => item.id === ref.id);
    if (ref.url && ref.url !== next?.url) URL.revokeObjectURL(ref.url);
    if (!next || next.status === "done") pendingFiles.delete(ref.id);
  }
});

/** 用同一份选型规则校验上传和引用素材。 */
export function currentComposerModel(): ModelInfo | undefined {
  const { mode, modelByMode } = useComposerStore.getState();
  const models = useComposerModelsStore.getState().byKind[mode]?.models ?? [];
  return composerModel(models, mode, modelByMode[mode]);
}

/**
 * 加进一种参考素材后，生成方式不收它就切到收它的方式（优先全能参考）：
 * 与画布里「文生视频」节点连上图片线、音频线时自动变成全能参考是同一条规则（opToAcceptSource）。
 */
function switchOpToAccept(model: ModelInfo, kind: RefKind) {
  const store = useComposerStore.getState();
  const params = store.paramsByModel[model.key] ?? {};
  const hasImage = store.refs.some((ref) => ref.kind === "image");
  const op = currentOp(model.capabilities, params, hasImage);
  const next = opToAcceptSource(model.capabilities, op, kind);
  if (next) store.setParam(model.key, "op", next);
}

/** 这种素材已经放进输入卡片几个 */
const usedOf = (kind: RefKind) =>
  useComposerStore.getState().refs.filter((ref) => ref.kind === kind).length;

/** 游客素材保留在当前标签页，支持撤销和替换，登录后再上传。 */
export function stageReference(file: File, previous?: ComposerRef) {
  const kind = refKindOfFile(file);
  if (!kind) return;
  const store = useComposerStore.getState();
  if (store.sending || (previous && !store.refs.includes(previous))) return;
  const id = previous?.id ?? crypto.randomUUID();
  const url = kind === "audio" ? undefined : URL.createObjectURL(file);
  pendingFiles.set(id, file);
  const item: ComposerRef = { id, kind, status: "local", name: file.name, url };
  if (previous) store.updateRef(id, item);
  else store.addRef(item);
}

/** 替换素材也要按当前模型校验，数量检查扣除被替换的那一份。 */
function checkReference(model: ModelInfo, kind: RefKind, file: File, replacing = false) {
  const caps = model.capabilities;
  const spec = acceptableRefKinds(caps).includes(kind) ? caps.refs[kind] : undefined;
  const reason = refUploadError(spec, kind, file, usedOf(kind) - (replacing ? 1 : 0));
  if (reason) toast.error(reason);
  return !reason;
}

/** 临时图已在输入框中。模型不接收时保留缩略图，用户可以换模型后重试。 */
function resumeReference(model: ModelInfo, ref: ComposerRef) {
  const store = useComposerStore.getState();
  if (store.sending || !store.refs.includes(ref)) return;
  const file = pendingFiles.get(ref.id);
  if (!file || !checkReference(model, ref.kind, file, true)) {
    store.updateRef(ref.id, { status: "error" });
    return;
  }
  store.updateRef(ref.id, { status: "uploading" });
  switchOpToAccept(model, ref.kind);
  void upload(ref.id, file);
}

/** 编辑成功后原位换图，网络或模型校验失败保留原素材。 */
export async function replaceImage(
  model: ModelInfo,
  ref: ComposerRef,
  file: File,
  signal?: AbortSignal,
) {
  const store = useComposerStore.getState();
  if (store.sending || !store.refs.includes(ref) || signal?.aborted) return false;
  if (!checkReference(model, "image", file, true)) return false;
  if (!(await upload(ref.id, file, signal))) return false;
  switchOpToAccept(model, "image");
  return true;
}

/** 只写回发起上传时的那份素材。请求层负责失败提示，换图失败时保留可用的原图。 */
async function upload(id: string, file: File, editorSignal?: AbortSignal) {
  const { refs, updateRef } = useComposerStore.getState();
  const ref = refs.find((item) => item.id === id);
  if (!ref) return false;
  const controller = new AbortController();
  const signal = editorSignal
    ? AbortSignal.any([editorSignal, controller.signal])
    : controller.signal;
  const unsubscribe = useComposerStore.subscribe((state, previous) => {
    if (state.refs !== previous.refs && !state.refs.includes(ref)) controller.abort();
    if (state.sending && ref.status === "done") controller.abort();
  });
  const asset = await uploadAsset(file, { signal }).catch(() => null);
  unsubscribe();
  if (signal.aborted) return false;
  if (!asset) {
    if (ref.status === "uploading") updateRef(id, { status: "error" });
    return false;
  }
  updateRef(id, { assetId: asset.id, url: asset.url, name: file.name, status: "done" });
  return true;
}

/**
 * 把选中 / 粘贴 / 拖入的文件加成参考素材并上传。校验与画布的参考素材卡是同一套（refUploadError）：
 * 种类认不认、模型收不收、这种素材满没满、单个文件大不大；通过的立即显示缩略图并上传。
 * @param model 当前模型；没有可用模型时什么都不加
 * @param files 文件
 * @param localOnly 游客只做本地校验和预览
 */
export function addReferenceFiles(model: ModelInfo | undefined, files: File[], localOnly = false) {
  if (!model || useComposerStore.getState().sending) return;
  for (const file of files) {
    const kind = refKindOfFile(file);
    if (!kind) {
      toast.error("参考只支持图片、视频和音频");
      continue;
    }
    if (!checkReference(model, kind, file)) continue;
    if (localOnly) {
      stageReference(file);
      switchOpToAccept(model, kind);
      continue;
    }
    const id = crypto.randomUUID();
    const url = kind === "audio" ? undefined : URL.createObjectURL(file);
    pendingFiles.set(id, file);
    useComposerStore.getState().addRef({ id, kind, name: file.name, url, status: "uploading" });
    switchOpToAccept(model, kind);
    void upload(id, file);
  }
}

/**
 * 把已有素材（对话里的结果、重新编辑还原的参考）加为参考，不重新上传。
 * 当前模型不收这种素材或已满时仍然加进去（用户可能马上换模型），但用 toast 说明原因，
 * 超出的会在输入卡片里标黄，发送前会提示移除。
 * @param model 当前模型
 * @param asset 素材
 */
export function addReferenceAsset(
  model: ModelInfo | undefined,
  asset: { kind: RefKind; assetId: string; url?: string; name: string },
) {
  const store = useComposerStore.getState();
  if (store.refs.some((ref) => ref.assetId === asset.assetId && ref.kind === asset.kind)) {
    toast.info("已经在参考里了");
    return;
  }
  const reason = model
    ? refUploadError(
        model.capabilities.refs[asset.kind],
        asset.kind,
        { size: 0 },
        usedOf(asset.kind),
      )
    : "暂无可用模型";
  store.addRef({ id: crypto.randomUUID(), status: "done", ...asset });
  if (reason) {
    toast.warning(`已加入参考，但${reason}`);
    return;
  }
  if (model) switchOpToAccept(model, asset.kind);
  toast.success("已加入输入卡片的参考");
}

/**
 * 输入卡片的参考素材：选文件 / 粘贴 / 拖入后立即显示缩略图并上传，上传完成换成素材。
 * @param model 当前模型
 * @param guest 游客可选择参考素材，上传等到登录后
 * @returns addFiles 添加文件；retry 重试上传失败的；remove 移除
 */
export function useComposerRefs(model: ModelInfo | undefined, guest = false) {
  const addFiles = useCallback(
    (files: File[]) => addReferenceFiles(model, files, guest),
    [model, guest],
  );

  const hasLocal = useComposerStore(
    (state) => !state.sending && state.refs.some((ref) => ref.status === "local"),
  );

  useEffect(() => {
    if (guest || !model || !hasLocal) return;
    /** 登录和解码的先后顺序不固定。每次执行都取实时状态，重复挂载时跳过已开始的上传。 */
    for (const ref of useComposerStore.getState().refs) {
      if (ref.status === "local") resumeReference(model, ref);
    }
  }, [model, hasLocal, guest]);

  const retry = useCallback(
    (id: string) => {
      const ref = useComposerStore.getState().refs.find((item) => item.id === id);
      if (!guest && model && ref?.status === "error") resumeReference(model, ref);
    },
    [model, guest],
  );

  const remove = useCallback((id: string) => {
    const store = useComposerStore.getState();
    if (store.sending) return;
    const file = pendingFiles.get(id);
    store.removeRef(id);
    return file;
  }, []);

  return { addFiles, retry, remove };
}
