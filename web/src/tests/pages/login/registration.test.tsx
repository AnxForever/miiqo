import { afterAll, afterEach, beforeAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { useState } from "react";

import * as auth from "@/api/auth";
import { AuthPanel, type AuthMode } from "@/pages/login/auth-panel";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";
import { ApiError } from "@/utils/requests/request";
import { getToken } from "@/utils/storage/token";

const email = "sky+studio@example.com";
const password = "test phrase";
const session = { token: "local-session", expire_at: 4102444800, role: "user" };
const registered = mock((_firstUser: boolean) => {});
const login = mock(async () => {});
const register = spyOn(auth, "register").mockResolvedValue(session);
const send = spyOn(auth, "sendRegisterCode").mockResolvedValue(null);

let dom: DomEnv;
let view: Awaited<ReturnType<DomEnv["mount"]>> | undefined;

function Panel({ needCode, domain }: { needCode: boolean; domain?: string }) {
  const [mode, setMode] = useState<AuthMode>("register");
  const [username, setUsername] = useState("");
  const [previousPassword, setPassword] = useState("previous");
  return (
    <AuthPanel
      mode={mode}
      config={{
        register_enabled: true,
        email_verify_required: needCode,
        register_email_domain: domain,
      }}
      registerOpen
      registerClosedHint={false}
      username={username}
      password={previousPassword}
      loading={false}
      loginError=""
      onModeChange={setMode}
      onUsernameChange={setUsername}
      onPasswordChange={setPassword}
      onSubmit={login}
      onRegistered={registered}
    />
  );
}

beforeAll(async () => {
  dom = await installStaticMotionDom();
});
beforeEach(() => {
  register.mockReset().mockResolvedValue(session);
  send.mockReset().mockResolvedValue(null);
  registered.mockClear();
  login.mockClear();
});
afterEach(async () => {
  await view?.unmount();
  view?.container.remove();
  view = undefined;
  localStorage.clear();
});
afterAll(() => {
  register.mockRestore();
  send.mockRestore();
  dom.restore();
});

const field = (id: string) => document.querySelector<HTMLInputElement>("#" + id)!;
const submit = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const sendButton = () =>
  [...document.querySelectorAll("button")].find((button) =>
    /发送验证码|发送中|重发/.test(button.textContent ?? ""),
  )!;

async function fill(needCode = true) {
  view = await dom.mount(<Panel needCode={needCode} />);
  await dom.type(field("reg-email"), "\u00a0" + email + "  ");
  if (needCode) await dom.type(field("reg-code"), "038 617");
  await dom.type(field("reg-password"), password);
  await dom.type(field("reg-confirm"), password);
}

/** 同一次 React 更新前连续提交，覆盖按钮和回车同时触发的情形。 */
async function submitTwice() {
  const form = document.querySelector("form")!;
  await dom.act(() => {
    form.dispatchEvent(new dom.win.Event("submit", { bubbles: true, cancelable: true }));
    form.dispatchEvent(new dom.win.Event("submit", { bubbles: true, cancelable: true }));
  });
}

test("米可只向白名单邮箱发码，修改为其他域名后无法提交", async () => {
  view = await dom.mount(<Panel needCode domain="gmail.com" />);
  const input = field("reg-email");
  expect(input.placeholder).toBe("you@gmail.com");
  expect(input.getAttribute("aria-describedby")).toContain("reg-domain");
  expect(document.querySelector("#reg-domain")?.textContent).toContain("@gmail.com");
  await dom.type(input, "first.last+tag@GMAIL.COM");
  await dom.click(sendButton());
  expect(send.mock.calls).toEqual([[{ email: "first.last+tag@GMAIL.COM" }]]);
  for (const address of ["a@qq.com", "a@sub.gmail.com", "a@gmail.com.example", "a@fakegmail.com"]) {
    await dom.type(input, address);
    expect(sendButton().disabled).toBe(true);
    await dom.type(field("reg-code"), "123456");
    await dom.type(field("reg-password"), password);
    await dom.type(field("reg-confirm"), password);
    await dom.click(submit());
    expect(document.querySelector("#reg-email-error")?.textContent).toContain("@gmail.com");
    expect(register).not.toHaveBeenCalled();
  }
  await dom.type(input, "another@gmail.com");
  expect(sendButton().disabled).toBe(false);
  expect(document.querySelector("#reg-email-error")).toBeNull();
});

test("注册只提交邮箱、密码和六位验证码，同一帧重复提交一次，回调前已有会话", async () => {
  const pending = Promise.withResolvers<auth.RegisterResponse>();
  register.mockReturnValueOnce(pending.promise);
  await fill();
  expect(document.querySelectorAll("#reg-username")).toHaveLength(0);
  expect(field("reg-email").value).toBe(email);
  const toggle = field("reg-password").parentElement!.querySelector("button")!;
  await dom.click(toggle);
  expect(field("reg-password").type).toBe("text");
  expect(field("reg-confirm").type).toBe("password");
  await dom.click(toggle);
  expect(field("reg-password").type).toBe("password");
  await submitTwice();
  expect(register.mock.calls).toEqual([[{ email, password, code: "038617" }]]);
  expect(submit().disabled).toBe(true);
  expect(sendButton().disabled).toBe(true);
  expect(registered).not.toHaveBeenCalled();
  await dom.act(async () => pending.resolve(session));
  expect(getToken()).toBe(session.token);
  expect(registered.mock.calls).toEqual([[false]]);
});

test("免验证注册省略验证码字段，根据返回角色提示首个管理员", async () => {
  register.mockResolvedValueOnce({ ...session, role: "super_admin" });
  await fill(false);
  expect(document.querySelectorAll("#reg-code")).toHaveLength(0);
  await dom.click(submit());
  expect(register.mock.calls).toEqual([[{ email, password }]]);
  expect(registered.mock.calls).toEqual([[true]]);
});

test("发码期间不能重复发码或提交，重发失败保留旧码，成功清空旧码及错误", async () => {
  await fill();
  const pending = Promise.withResolvers<null>();
  send.mockReturnValueOnce(pending.promise);
  register.mockRejectedValueOnce(new ApiError("expired", 53003, 400));
  await dom.click(submit());
  expect(field("reg-code").getAttribute("aria-invalid")).toBe("true");
  const button = sendButton();
  await dom.act(() => {
    button.click();
    button.click();
  });
  expect(send).toHaveBeenCalledTimes(1);
  expect(submit().disabled).toBe(true);
  await submitTwice();
  expect(register).toHaveBeenCalledTimes(1);
  await dom.act(async () => pending.resolve(null));
  expect(field("reg-code").value).toBe("");
  expect(field("reg-code").getAttribute("aria-invalid")).toBe("false");
  expect(button.textContent).toContain("60 秒后重发");
  expect(button.disabled).toBe(true);
  await dom.type(field("reg-code"), "000123");

  const clock = spyOn(Date, "now").mockReturnValue(Date.now() + 61000);
  try {
    await dom.act(() => {
      dom.win.dispatchEvent(new dom.win.Event("focus"));
    });
    expect(button.disabled).toBe(false);
    send.mockRejectedValueOnce(new Error("offline"));
    await dom.click(button);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("验证码发送失败");
    expect(field("reg-code").value).toBe("000123");
    await dom.click(button);
    expect(field("reg-code").value).toBe("");
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0);
  } finally {
    clock.mockRestore();
  }
});

test("换邮箱清除验证码，旧请求不能覆盖新地址的输入、错误或冷却", async () => {
  await fill();
  const first = Promise.withResolvers<null>();
  const second = Promise.withResolvers<null>();
  send.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  await dom.click(sendButton());
  await dom.type(field("reg-email"), "second@example.com");
  expect(field("reg-code").value).toBe("");
  expect(sendButton().disabled).toBe(false);
  await dom.click(sendButton());
  await dom.act(async () => first.reject(new ApiError("conflict", 53002, 409)));
  expect(sendButton().disabled).toBe(true);
  expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0);
  await dom.type(field("reg-email"), email);
  await dom.type(field("reg-code"), "987654");
  await dom.act(async () => second.resolve(null));
  expect(field("reg-code").value).toBe("987654");
  expect(sendButton().disabled).toBe(false);
  await dom.type(field("reg-email"), "SECOND@example.com");
  expect(sendButton().disabled).toBe(true);
});

test("邮箱已注册可转登录，带入邮箱、清掉旧密码，仍允许既有用户名登录", async () => {
  await fill();
  send.mockRejectedValueOnce(new ApiError("conflict", 53002, 409));
  await dom.click(sendButton());
  expect(field("reg-email").getAttribute("aria-describedby")).toBe("reg-email-error");
  expect(document.querySelector("#reg-email-error")?.textContent).toContain("该邮箱已注册");
  await dom.click(
    [...document.querySelectorAll("button")].find((button) => button.textContent === "去登录"),
  );
  expect(field("username").value).toBe(email);
  expect(field("username").maxLength).toBe(128);
  expect(field("password").value).toBe("");
  expect(document.activeElement?.id).toBe("password");
  await dom.type(field("username"), "legacy-user");
  await dom.type(field("password"), "123456");
  expect(document.querySelector("form")?.checkValidity()).toBe(true);
  await submitTwice();
  expect(login).toHaveBeenCalledTimes(1);
});

test("无效输入定位到首个错误，注册异常就地提示后可以重试", async () => {
  await fill();
  await dom.type(field("reg-code"), "12");
  await dom.click(submit());
  expect(register).not.toHaveBeenCalled();
  expect(document.activeElement?.id).toBe("reg-code");
  expect(field("reg-code").getAttribute("aria-describedby")).toBe("reg-code-error");
  await dom.type(field("reg-code"), "012345");
  register.mockRejectedValueOnce(new ApiError("conflict", 20002, 409));
  await dom.click(submit());
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("注册失败");
  expect(submit().disabled).toBe(false);
  await dom.click(submit());
  expect(registered).toHaveBeenCalledTimes(1);
});

test("注册表单卸载后到达的响应不能覆盖当前会话或触发跳转", async () => {
  await fill(false);
  const pending = Promise.withResolvers<auth.RegisterResponse>();
  register.mockReturnValueOnce(pending.promise);
  await dom.click(submit());
  expect(register).toHaveBeenCalledTimes(1);
  await view!.unmount();
  view!.container.remove();
  view = undefined;
  await dom.act(async () => pending.resolve(session));
  expect(getToken()).toBeNull();
  expect(registered).not.toHaveBeenCalled();
});

test("标签支持方向键切换，密码框保留原有的键盘登录入口", async () => {
  view = await dom.mount(<Panel needCode />);
  const tabs = document.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  await dom.act(() => {
    tabs[1].focus();
    tabs[1].dispatchEvent(
      new dom.win.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    );
  });
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement?.textContent).toBe("登录");
  expect(field("password")?.autocomplete).toBe("current-password");
});

test("保存会话中断时清掉部分写入并引导登录已创建的账号", async () => {
  await fill(false);
  const storage = dom.win.Storage.prototype;
  const write = storage.setItem;
  const save = spyOn(storage, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === "video_design_token_expire_at") throw new Error("quota");
    write.call(this, key, value);
  });
  try {
    await dom.click(submit());
    expect(getToken()).toBeNull();
    expect(document.querySelector("#reg-email-error")?.textContent).toContain("账号已创建");
    expect(registered).not.toHaveBeenCalled();
  } finally {
    save.mockRestore();
  }
});

test("弹窗退出动画期间仍挂载的注册页丢弃迟到的注册结果", async () => {
  await fill(false);
  const pending = Promise.withResolvers<auth.RegisterResponse>();
  register.mockReturnValueOnce(pending.promise);
  const dialog = view!.container;
  dialog.dataset.slot = "dialog-content";
  await dom.click(submit());
  expect(register).toHaveBeenCalledTimes(1);
  dialog.setAttribute("data-closed", "");
  await dom.act(async () => pending.resolve(session));
  expect(getToken() === null).toBe(true);
  expect(registered).not.toHaveBeenCalled();
});
