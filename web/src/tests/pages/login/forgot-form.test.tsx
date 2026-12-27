import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from "bun:test";

import * as auth from "@/api/auth";
import type { ForgotForm as ForgotFormType } from "@/pages/login/forgot-form";
import type { DomEnv } from "@/tests/helpers/dom";

/**
 * 找回密码表单：新密码要输两遍且一致才能提交。
 * 用 jsdom 挂载真实表单，只把后端接口换成可记录调用的假实现。
 */

const resets: { email: string; code: string; password: string }[] = [];
const sendCode = spyOn(auth, "sendForgotPasswordCode").mockResolvedValue(null);
const resetPassword = spyOn(auth, "resetPasswordByEmail").mockImplementation(async (body) => {
  resets.push(body);
  return null;
});

let dom: DomEnv;
let view: Awaited<ReturnType<DomEnv["mount"]>>;
let ForgotForm: typeof ForgotFormType;
let done = 0;

beforeAll(async () => {
  const { installDom } = await import("@/tests/helpers/dom");
  dom = await installDom();
  ForgotForm = (await import("@/pages/login/forgot-form")).ForgotForm;
});

afterAll(() => {
  sendCode.mockRestore();
  resetPassword.mockRestore();
  dom.restore();
});

beforeEach(async () => {
  resets.length = 0;
  done = 0;
  view = await dom.mount(
    <ForgotForm
      onDone={() => {
        done += 1;
      }}
    />,
  );
});

afterEach(async () => {
  await view.unmount();
  view.container.remove();
});

const field = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLInputElement>(`#${id}`);

/** 填满邮箱、验证码和两次密码，返回挂载结果 */
async function fill(password: string, confirm: string) {
  await dom.type(field(view.container, "forgot-email"), "a@x.com");
  await dom.type(field(view.container, "forgot-code"), "123456");
  await dom.type(field(view.container, "forgot-password"), password);
  await dom.type(field(view.container, "forgot-confirm"), confirm);
  return view;
}

const submit = (container: HTMLElement) =>
  dom.click(container.querySelector<HTMLButtonElement>('button[type="submit"]'));

describe("找回密码：新密码输两遍", () => {
  test("表单里有「再次输入新密码」，且是密码框", async () => {
    const { container } = view;
    const confirm = field(container, "forgot-confirm");
    expect(confirm).not.toBeNull();
    expect(confirm?.getAttribute("placeholder")).toBe("再次输入新密码");
    expect(confirm?.getAttribute("type")).toBe("password");
    expect(confirm?.getAttribute("autocomplete")).toBe("new-password");
  });

  test("两次不一致：提示并拦住，不调用重置接口", async () => {
    const { container } = await fill("newpass123", "newpass124");
    await submit(container);
    await dom.flush();
    expect(resets).toHaveLength(0);
    expect(done).toBe(0);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("两次输入的密码不一致");
  });

  test("确认框留空：提示再次输入，不调用接口", async () => {
    const { container } = await fill("newpass123", "");
    await submit(container);
    await dom.flush();
    expect(resets).toHaveLength(0);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("请再次输入密码");
  });

  test("两次一致：照常提交，只发一份新密码", async () => {
    const { container } = await fill("newpass123", "newpass123");
    await submit(container);
    await dom.flush();
    expect(resets).toEqual([{ email: "a@x.com", code: "123456", password: "newpass123" }]);
    expect(done).toBe(1);
  });

  test("不一致被拦下后改对确认框，能直接提交，之前的提示消失", async () => {
    const { container } = await fill("newpass123", "oops");
    await submit(container);
    await dom.flush();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    await dom.type(field(container, "forgot-confirm"), "newpass123");
    await submit(container);
    await dom.flush();
    expect(resets).toHaveLength(1);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

test("新密码下限按字符数校验，上限按 UTF-8 字节校验，重复提交只发一次", async () => {
  const { container } = await fill("海边的日落", "海边的日落");
  await submit(container);
  expect(resets).toHaveLength(0);
  expect(container.querySelector("[role=alert]")?.textContent).toContain("8");
  const long = "帧".repeat(25);
  await fill(long, long);
  await submit(container);
  expect(resets).toHaveLength(0);
  expect(container.querySelector("[role=alert]")?.textContent).toContain("72");
  await fill("周五傍晚去看落日", "周五傍晚去看落日");
  const form = container.querySelector("form")!;
  await dom.act(async () => {
    for (let i = 0; i < 2; i++)
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(resets).toHaveLength(1);
});

test("找回密码更换收件人时清空旧验证码，迟到的发送结果只影响原邮箱", async () => {
  const { container } = view;
  const email = field(container, "forgot-email");
  const code = field(container, "forgot-code");
  const send = container.querySelector<HTMLButtonElement>(".mq-auth-send")!;
  let finish!: () => void;
  sendCode.mockClear();
  sendCode.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve(null);
      }),
  );
  await dom.type(email, "first@example.test");
  await dom.type(code, "129358");
  await dom.act(async () => {
    send.click();
    send.click();
  });
  expect(sendCode).toHaveBeenCalledTimes(1);
  await dom.type(email, "second@example.test");
  expect(code?.value).toBe("");
  await dom.type(code, "962345");
  await dom.act(async () => finish());
  expect(send.disabled).toBeFalse();
  expect(code?.value).toBe("962345");
  await dom.type(email, "FIRST@example.test");
  expect(send.disabled).toBeTrue();
  expect(code?.value).toBe("");
});
