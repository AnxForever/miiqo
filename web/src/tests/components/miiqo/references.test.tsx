import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import { StrictMode } from "react";
import { toast } from "sonner";

import * as assets from "@/api/asset";
import type { AssetDto } from "@/api/asset/type";
import type { ModelInfo } from "@/api/model/type";
import { ReferenceUpload, References, useReferences } from "@/components/miiqo/references";
import { replaceImage, stageReference, useComposerRefs } from "@/hooks/use-composer-refs";
import type { useGeneration } from "@/hooks/use-generation";
import { useComposerStore } from "@/store/composer";
import { installDom, type DomEnv } from "@/tests/helpers/dom";
import { defaultCapabilities } from "@/utils/admin/model-template";

const model: ModelInfo = {
  key: "sample",
  label: "Demo",
  kind: "video",
  capabilities: defaultCapabilities("video"),
  pricing: { billing: "per_call", unit: 1 },
};
const file = new File(["demo"], "demo.png", { type: "image/png" });
const asset = { id: "8", url: "/assets/8" } as AssetDto;
const store = useComposerStore.getState;
let dom: DomEnv;
let view: Awaited<ReturnType<DomEnv["mount"]>> | undefined;
const upload = spyOn(assets, "uploadAsset").mockResolvedValue(asset);
const revoke = spyOn(URL, "revokeObjectURL");

beforeAll(async () => {
  dom = await installDom();
});
afterEach(async () => {
  await view?.unmount();
  view = undefined;
  useComposerStore.setState(useComposerStore.getInitialState());
  upload.mockClear();
  revoke.mockClear();
});
afterAll(() => {
  upload.mockRestore();
  revoke.mockRestore();
  dom.restore();
});

function Composer({ guest }: { guest: boolean }) {
  const selected = model;
  const refs = useComposerStore((state) => state.refs);
  const sending = useComposerStore((state) => state.sending);
  const refTools = useComposerRefs(selected, guest);
  const generation = { refs, sending, model: selected, refTools } as ReturnType<
    typeof useGeneration
  >;
  const tools = useReferences(generation, guest);
  return (
    <>
      <References generation={generation} tools={tools} ratio={1} />
      <ReferenceUpload tools={tools} disabled={sending} />
    </>
  );
}

async function mount(guest = false) {
  await view?.unmount();
  view = await dom.mount(
    <StrictMode>
      <Composer guest={guest} />
    </StrictMode>,
  );
}

async function remove() {
  await dom.click(view!.container.querySelector(".mq-remove"));
  expect(store().refs).toHaveLength(0);
  const action = toast.getToasts().at(-1)?.action as { onClick: () => void };
  return () => dom.act(async () => action.onClick());
}

test("游客撤销移除后保留原文件，登录重复挂载也只上传一次", async () => {
  stageReference(file);
  await mount(true);
  const undo = await remove();
  await undo();
  expect(store().refs[0].status).toBe("local");
  expect(upload).not.toHaveBeenCalled();
  const url = store().refs[0].url;
  await mount();
  await mount();
  expect(upload).toHaveBeenCalledTimes(1);
  expect(upload.mock.calls[0][0]).toBe(file);
  expect(store().refs[0]).toMatchObject({ status: "done", assetId: asset.id });
  expect(revoke).toHaveBeenCalledWith(url);
});

test("登录后点击游客阶段的撤销，不能把已删除的本地图片带回草稿", async () => {
  stageReference(file);
  await mount(true);
  const undo = await remove();
  await mount();
  await undo();
  expect(store().refs).toEqual([]);
  expect(upload).not.toHaveBeenCalled();
});

test("发送失败后，即使草稿未清空也不能再撤销之前的移除", async () => {
  stageReference(file);
  await mount();
  const undo = await remove();
  await dom.act(async () => {
    store().setSending(true);
    store().setSending(false);
  });
  await undo();
  expect(store().refs).toEqual([]);
});

test("模型就绪后才进入草稿的本地图也只续传一次", async () => {
  await mount();
  await dom.act(async () => stageReference(file));
  expect(upload).toHaveBeenCalledTimes(1);
  expect(store().refs[0].status).toBe("done");
});

test("过期的裁剪结果不能覆盖刚刚换好的本地图", () => {
  const createObjectURL = URL.createObjectURL;
  let sequence = 0;
  URL.createObjectURL = () => `blob:miiqo-${++sequence}`;
  try {
    stageReference(file);
    const original = store().refs[0];
    stageReference(new File(["new"], "second.png", { type: file.type }), original);
    const current = store().refs[0];
    stageReference(file, original);
    expect(store().refs[0]).toBe(current);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith(original.url);
  } finally {
    URL.createObjectURL = createObjectURL;
  }
});

test("编辑器独占粘贴和拖放，每次只暂存一张图，关闭时丢弃", async () => {
  stageReference(file);
  await mount();
  const original = store().refs[0];
  await dom.click(view!.container.querySelector(".mq-tile"));
  const dialog = document.querySelector(".mq-dialog")!;
  const saved = Object.getOwnPropertyDescriptor(globalThis, "Image");
  let reads = 0;
  let bubbled = 0;
  const page = () => bubbled++;
  class TestImage {
    async decode() {
      reads++;
    }
  }
  Object.defineProperty(globalThis, "Image", { configurable: true, value: TestImage });
  window.addEventListener("paste", page);
  window.addEventListener("drop", page);
  try {
    for (const type of ["paste", "dragover", "drop"]) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, type === "paste" ? "clipboardData" : "dataTransfer", {
        value: { files: [file, file], types: ["Files"] },
      });
      await dom.act(async () => {
        dialog.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(true);
    }
    expect(reads).toBe(2);
    expect(bubbled).toBe(0);
    const src = dialog.querySelector("img")!.src;
    expect(src).toStartWith("blob:");
    await dom.click(dialog.querySelector('[data-slot="dialog-close"]'));
    expect(revoke).toHaveBeenCalledWith(src);
    expect(store().refs[0]).toBe(original);
    expect(upload).toHaveBeenCalledTimes(1);
  } finally {
    window.removeEventListener("paste", page);
    window.removeEventListener("drop", page);
    if (saved) Object.defineProperty(globalThis, "Image", saved);
    else Reflect.deleteProperty(globalThis, "Image");
  }
});

test("换图上传失败保留原图和素材 ID", async () => {
  stageReference(file);
  await mount();
  const original = store().refs[0];
  upload.mockRejectedValueOnce(new Error("upload failed"));
  expect(await replaceImage(model, original, file)).toBe(false);
  expect(store().refs[0]).toBe(original);
  expect(original.url).toBe(asset.url);
});

test("清空草稿释放预览并中止上传，迟到的响应不能写入新草稿", async () => {
  const pending = Promise.withResolvers<AssetDto>();
  upload.mockReturnValueOnce(pending.promise);
  stageReference(file);
  const url = store().refs[0].url;
  await mount();
  await dom.act(async () => store().clearDraft());
  const next = store().refs;
  await dom.act(async () => pending.resolve(asset));
  expect(upload.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(revoke).toHaveBeenCalledTimes(1);
  expect(revoke).toHaveBeenCalledWith(url);
  expect(store().refs).toBe(next);
});

test("游客按当前模型添加多份参考素材，登录前全部在本地，登录后各续传一次", async () => {
  await mount(true);
  const input = view!.container.querySelector<HTMLInputElement>('input[type="file"]')!;
  expect(input.multiple).toBe(true);
  const media = [file, new File(["video"], "sunrise.mp4", { type: "video/mp4" })];
  Object.defineProperty(input, "files", { value: media });
  await dom.act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(store().refs.map((ref) => [ref.kind, ref.status])).toEqual([
    ["image", "local"],
    ["video", "local"],
  ]);
  expect(upload).not.toHaveBeenCalled();
  await mount();
  expect(upload).toHaveBeenCalledTimes(2);
  expect(store().refs.every((ref) => ref.status === "done")).toBe(true);
});
