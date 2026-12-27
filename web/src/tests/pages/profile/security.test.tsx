import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { mapMe } from "@/api/me";
import { useMeStore } from "@/store/me";
import { installDom, type DomEnv } from "@/tests/helpers/dom";
import { ApiError } from "@/utils/requests/request";
import service from "@/utils/requests/service";
import { getToken, setToken } from "@/utils/storage/token";
import { PASSWORD_LOCK_MS } from "@/utils/profile/password-form";
import { SecurityTab } from "@/pages/profile/security-tab";

let env: DomEnv;
beforeAll(async () => {
  env = await installDom();
});
afterAll(() => env.restore());

const signIn = (id: number) => {
  setToken("demo-session-" + id, Math.floor(Date.now() / 1000) + 3600, "user");
  useMeStore.getState().setMe(
    mapMe({
      id,
      username: "user-" + id,
      role: "user",
      email: "",
      avatar_url: "",
      nickname: "",
      created_at: "",
      email_verified_at: null,
    }),
  );
};
const field = (id: string) => document.querySelector<HTMLInputElement>("#pw-" + id)!;
const submit = () =>
  document
    .querySelector("form")!
    .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
const fill = async () => {
  await env.type(field("old"), "old sample");
  await env.type(field("new"), "新的示例密码");
  await env.type(field("confirm"), "新的示例密码");
};

test("密码管理器可识别三个字段，输入和明文显示时闭眼，提交成功后清空并隐藏", async () => {
  signIn(35);
  const put = spyOn(service, "put").mockResolvedValue({
    token: "example-renewed",
    expire_at: Math.floor(Date.now() / 1000) + 2000,
    role: "user",
  });
  const { container, unmount } = await env.mount(<SecurityTab />);
  try {
    const mascot = () =>
      container.querySelector("[data-password-pose]")?.getAttribute("data-password-pose");
    expect(field("old").autocomplete).toBe("current-password");
    expect(field("confirm").autocomplete).toBe("new-password");
    expect(field("new").autocomplete).toBe("new-password");
    const toggle = container.querySelector('button[aria-controls="pw-new"]');
    expect(toggle).toBeTruthy();
    await env.act(async () => field("new").focus());
    expect(mascot()).toBe("sleep");
    await fill();
    await env.click(toggle);
    await env.act(async () => field("new").blur());
    expect(field("new").type).toBe("text");
    expect(mascot()).toBe("sleep");
    await env.act(async () => {
      submit();
      submit();
    });
    expect(put.mock.calls).toHaveLength(1);
    expect(getToken()).toBe("example-renewed");
    expect(field("new").value).toBe("");
    expect(field("new").type).toBe("password");
    expect(mascot()).toBe("success");
  } finally {
    put.mockRestore();
    await unmount();
  }
});

test("更换账号清空敏感字段，上一请求回执不覆盖当前会话", async () => {
  signIn(36);
  let resolve!: (value: unknown) => void;
  const put = spyOn(service, "put").mockImplementation(
    () =>
      new Promise((res) => {
        resolve = res;
      }),
  );
  const { unmount } = await env.mount(<SecurityTab />);
  try {
    await fill();
    await env.act(async () => {
      submit();
      submit();
    });
    expect(put.mock.calls).toHaveLength(1);
    expect(field("old").disabled).toBeTrue();
    await env.act(async () => signIn(37));
    expect(field("old").value).toBe("");
    expect(field("new").disabled).toBeFalse();
    await env.act(async () =>
      resolve({
        token: "previous-session",
        expire_at: Math.floor(Date.now() / 1000) + 2000,
        role: "user",
      }),
    );
    expect(getToken()).toBe("demo-session-37");
  } finally {
    put.mockRestore();
    await unmount();
  }
});

test("当前账号更改密码锁定只跟随该账号，切换标签保留，过期后清除横幅", async () => {
  signIn(38);
  const put = spyOn(service, "put").mockRejectedValue(new ApiError("locked", 55004, 400));
  const now = Date.now();
  const clock = spyOn(Date, "now").mockReturnValue(now);
  let view = await env.mount(<SecurityTab />);
  try {
    await fill();
    await env.act(async () => {
      submit();
    });
    expect(view.container.textContent).toContain("15:00");
    await view.unmount();
    view = await env.mount(<SecurityTab />);
    expect(field("old").disabled).toBeTrue();
    await env.act(async () => signIn(39));
    expect(field("old").disabled).toBeFalse();
    await env.act(async () => signIn(38));
    expect(field("old").disabled).toBeTrue();
    clock.mockReturnValue(now + PASSWORD_LOCK_MS + 1);
    await env.act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(field("old").disabled).toBeFalse();
    expect(view.container.textContent).not.toContain("尝试过于频繁");
  } finally {
    clock.mockRestore();
    put.mockRestore();
    await view.unmount();
  }
});
