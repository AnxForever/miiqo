import { describe, expect, test } from "bun:test";

import type { MeDto } from "@/api/me/type";
import { createMeStore } from "@/store/me";

const ME: MeDto = {
  id: "42",
  username: "lin",
  nickname: "",
  email: "a@b.com",
  role: "user",
  avatarUrl: null,
  createdAt: "2025-03-12T00:00:00Z",
  emailVerifiedAt: null,
};

describe("当前用户 store", () => {
  test("fetchMe 成功后写入 me，状态为 ready", async () => {
    const store = createMeStore({ getMe: async () => ME });
    expect(store.getState().status).toBe("idle");
    await store.getState().fetchMe();
    expect(store.getState().me).toEqual(ME);
    expect(store.getState().status).toBe("ready");
  });

  test("同一时刻多处触发只发一次请求", async () => {
    let calls = 0;
    const store = createMeStore({
      getMe: async () => {
        calls += 1;
        return ME;
      },
    });
    await Promise.all([store.getState().fetchMe(), store.getState().fetchMe()]);
    expect(calls).toBe(1);
  });

  test("失败时保留旧值并标记 error", async () => {
    let fail = false;
    const store = createMeStore({
      getMe: async () => {
        if (fail) throw new Error("boom");
        return ME;
      },
    });
    await store.getState().fetchMe();
    fail = true;
    await store.getState().fetchMe();
    expect(store.getState().me).toEqual(ME);
    expect(store.getState().status).toBe("error");
  });

  test("setMe 用接口返回的新资料替换（改昵称、换头像后全站同步）", () => {
    const store = createMeStore({ getMe: async () => ME });
    store.getState().setMe({ ...ME, nickname: "林间" });
    expect(store.getState().me?.nickname).toBe("林间");
    expect(store.getState().status).toBe("ready");
  });

  test.each(["成功", "失败"])("改名成功后忽略旧的资料读取结果（%s）", async (result) => {
    const read = Promise.withResolvers<MeDto>();
    const store = createMeStore({
      getMe: () => read.promise,
      patchMe: async ({ nickname }) => ({ ...ME, nickname }),
    });
    store.getState().setMe(ME);
    const pending = store.getState().fetchMe();
    await store.getState().updateNickname("新昵称");
    if (result === "成功") read.resolve(ME);
    else read.reject(new Error("断网"));
    await pending;
    expect(store.getState().me?.nickname).toBe("新昵称");
    expect(store.getState().status).toBe("ready");
  });

  test.each(["头像", "昵称"])("同时换头像和改名，%s先保存也能保留两项修改", async (first) => {
    const avatar = Promise.withResolvers<MeDto>();
    const name = Promise.withResolvers<MeDto>();
    const store = createMeStore({
      uploadAvatar: () => avatar.promise,
      patchMe: () => name.promise,
    });
    store.getState().setMe(ME);
    const savingAvatar = store.getState().updateAvatar(new Blob(), "a.webp");
    const savingName = store.getState().updateNickname("星河");
    const updatedAvatar = { ...ME, avatarUrl: "/files/a.webp" };
    if (first === "头像") {
      avatar.resolve(updatedAvatar);
      await savingAvatar;
    }
    name.resolve({ ...ME, nickname: "星河" });
    await savingName;
    if (first === "昵称") {
      avatar.resolve(updatedAvatar);
      await savingAvatar;
    }
    expect(store.getState().me).toEqual({ ...updatedAvatar, nickname: "星河" });
  });

  test("切换账号后旧账号的读写结果都不会影响新账号刷新", async () => {
    const previous = Promise.withResolvers<MeDto>();
    const nickname = Promise.withResolvers<MeDto>();
    const other = { ...ME, id: "84", nickname: "白云" };
    let first = true;
    const store = createMeStore({
      getMe: async () => {
        if (!first) return { ...other, nickname: "晚霞" };
        first = false;
        return previous.promise;
      },
      patchMe: () => nickname.promise,
    });
    store.getState().setMe(ME);
    const read = store.getState().fetchMe();
    const write = store.getState().updateNickname("旧账号");
    store.getState().setMe(other);
    const refresh = store.getState().fetchMe();
    previous.resolve(ME);
    nickname.resolve({ ...ME, nickname: "旧账号" });
    await Promise.all([read, write, refresh]);
    expect(store.getState().me).toEqual({ ...other, nickname: "晚霞" });
  });

  test("上传旧头像的回包不能撤销随后成功的移除操作", async () => {
    const avatar = Promise.withResolvers<MeDto>();
    const store = createMeStore({
      uploadAvatar: () => avatar.promise,
      deleteAvatar: async () => ME,
    });
    store.getState().setMe({ ...ME, avatarUrl: "/files/old.webp" });
    const uploading = store.getState().updateAvatar(new Blob(), "a.webp");
    await store.getState().removeAvatar();
    avatar.resolve({ ...ME, avatarUrl: "/files/a.webp" });
    await uploading;
    expect(store.getState().me?.avatarUrl).toBeNull();
  });
});
