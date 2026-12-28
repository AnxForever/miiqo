import { expect, spyOn, test } from "bun:test";
import * as api from "@/api/model";
import {
  watchModels,
  useComposerModelsStore,
  invalidateModelPrices,
  MODELS_TTL,
} from "@/store/models";
import { installStaticMotionDom } from "@/tests/helpers/dom";

test("同种输入框复用模型请求，过期、恢复可见及手动同步后刷新，卸载后停止", async () => {
  const dom = await installStaticMotionDom();
  const get = spyOn(api, "getModels").mockResolvedValue([]);
  const store = useComposerModelsStore;
  const start = Date.now();
  const now = spyOn(Date, "now").mockReturnValue(start);
  const show = () => document.dispatchEvent(new Event("visibilitychange"));
  const first = watchModels(store, "image");
  const second = watchModels(store, "image");
  try {
    await store.getState().load("image");
    expect(get).toHaveBeenCalledTimes(1);
    show();
    expect(get).toHaveBeenCalledTimes(1);
    first();
    now.mockReturnValue(start + MODELS_TTL + 1);
    show();
    expect(get).toHaveBeenCalledTimes(2);
    await store.getState().load("image");
    invalidateModelPrices();
    expect(get).toHaveBeenCalledTimes(3);
    await store.getState().load("image");
    second();
    now.mockReturnValue(start + MODELS_TTL * 3);
    show();
    expect(get).toHaveBeenCalledTimes(3);
  } finally {
    first();
    second();
    now.mockRestore();
    get.mockRestore();
    store.setState({ byKind: {} });
    dom.restore();
  }
});
