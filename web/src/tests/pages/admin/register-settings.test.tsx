import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";

import * as settings from "@/api/admin/settings";
import RegisterSettingsPage from "@/pages/admin/settings/register-settings";
import { useAdminStore } from "@/store/admin";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";

const initial = {
  register_enabled: true,
  miiqo_gmail_only: true,
  initial_credits: 17,
  default_max_active_tasks: 3,
  queue_multiplier: 4,
  queue_max_wait_minutes: 30,
  cli_token_days: 20,
};
const read = spyOn(settings, "getRegisterSettings").mockResolvedValue(initial);
const save = spyOn(settings, "updateRegisterSettings").mockImplementation(async (values) => values);
const previous = useAdminStore.getState();
const gmailSwitch = () =>
  view.container.querySelector('[role="switch"][aria-labelledby="miiqo-gmail-label"]');
let dom: DomEnv;
let view: Awaited<ReturnType<DomEnv["mount"]>>;

beforeAll(async () => {
  dom = await installStaticMotionDom();
});

afterEach(async () => {
  await view.unmount();
  view.container.remove();
  useAdminStore.setState(previous, true);
  save.mockClear();
});

afterAll(() => {
  read.mockRestore();
  save.mockRestore();
  dom.restore();
});

test("超级管理员可单独解除米可的 Gmail 限制，保留其他注册设置", async () => {
  useAdminStore.setState({ role: "super_admin" });
  view = await dom.mount(<RegisterSettingsPage />);
  const toggle = gmailSwitch();
  const submit = view.container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  expect(toggle?.getAttribute("aria-checked")).toBe("true");
  expect(submit.disabled).toBe(true);
  await dom.click(toggle);
  expect(submit.disabled).toBe(false);
  await dom.click(submit);
  expect(save.mock.calls).toEqual([[{ ...initial, miiqo_gmail_only: false }]]);
  expect(gmailSwitch()?.getAttribute("aria-checked")).toBe("false");
  expect(view.container.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(
    true,
  );
});

test("普通管理员能看到米可 Gmail 限制但无法保存", async () => {
  useAdminStore.setState({ role: "admin" });
  view = await dom.mount(<RegisterSettingsPage />);
  expect(gmailSwitch()?.hasAttribute("data-disabled")).toBe(true);
  expect(view.container.querySelector('button[type="submit"]')).toBeNull();
});

const refresh = () =>
  window.dispatchEvent(
    new CustomEvent("admin-config-changed", { detail: { targets: ["register_settings"] } }),
  );
const field = (id: string) => view.container.querySelector<HTMLInputElement>("#register-" + id)!;
const summary = () => view.container.querySelector('[data-slot="signup-preview"]')?.textContent;

test("注册预览按当前开关和并发设置解释生效结果，错误值不参与计算，可以放弃草稿", async () => {
  useAdminStore.setState({ role: "super_admin" });
  view = await dom.mount(<RegisterSettingsPage />);
  expect(summary()).toContain("@gmail.com");
  expect(summary()).toContain("12");
  await dom.click(gmailSwitch());
  expect(summary()).not.toContain("@gmail.com");
  await dom.click(field("enabled"));
  expect(summary()).toContain("注册已关闭");
  await dom.type(field("limit"), "6");
  expect(summary()).toContain("24");
  await dom.type(field("limit"), "88");
  expect(summary()).not.toContain("352");
  expect(field("limit").getAttribute("aria-invalid")).toBe("true");
  await dom.click(
    [...view.container.querySelectorAll("button")].find((b) => b.textContent === "放弃修改"),
  );
  expect(field("limit").value).toBe("3");
  expect(summary()).toContain("@gmail.com");
  expect(save).not.toHaveBeenCalled();
});

test("后台更新到达时保留手动填写的字段并采用其他新值，保存失败重试沿用草稿", async () => {
  useAdminStore.setState({ role: "super_admin" });
  view = await dom.mount(<RegisterSettingsPage />);
  await dom.type(field("credits"), "48");
  read.mockResolvedValueOnce({ ...initial, queue_multiplier: 7 });
  await dom.act(async () => {
    refresh();
  });
  expect(field("credits").value).toBe("48");
  expect(field("queue-multiplier").value).toBe("7");
  save.mockRejectedValueOnce(new Error("network"));
  const form = view.container.querySelector("form")!;
  const submit = () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await dom.act(async () => {
    submit();
    submit();
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(field("credits").value).toBe("48");
  expect(view.container.querySelector('[role="alert"]')?.textContent).toContain("保存失败");
  await dom.act(async () => {
    submit();
  });
  expect(save.mock.calls[1]?.[0]).toEqual({
    register_enabled: true,
    initial_credits: 48,
    default_max_active_tasks: 3,
    queue_multiplier: 7,
    queue_max_wait_minutes: 30,
    cli_token_days: 20,
  });
});

test("迟到的读取不覆盖保存结果，旧版接口未配置域名时不推断 Gmail 限制", async () => {
  useAdminStore.setState({ role: "super_admin" });
  read.mockResolvedValueOnce({ ...initial, miiqo_gmail_only: undefined });
  view = await dom.mount(<RegisterSettingsPage />);
  expect(gmailSwitch()).toBeNull();
  expect(summary()).not.toContain("@gmail.com");
  let finish!: (data: typeof initial) => void;
  read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await dom.act(async () => {
    refresh();
  });
  await dom.type(field("credits"), "88");
  await dom.click(view.container.querySelector("button[type=submit]"));
  await dom.act(async () => finish(initial));
  expect(field("credits").value).toBe("88");
});
