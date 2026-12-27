import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import i18n from "i18next";

import { ApiError } from "@/utils/requests/request";
import { formatDate } from "@/i18n/format";
import * as api from "@/api/admin/settings";
import type { SmtpSettings } from "@/api/admin/settings/type";
import { useAdminStore } from "@/store/admin";
import { installStaticMotionDom, type DomEnv } from "@/tests/helpers/dom";

const base: SmtpSettings = {
  host: "smtp.example.com",
  port: 587,
  encryption: "starttls",
  username: "mailer",
  has_password: true,
  from_address: "noreply@example.com",
  from_name: "米可",
  enabled: true,
  last_check_at: null,
  last_check_ok: null,
  last_check_error: "",
};
const read = spyOn(api, "getSmtpSettings").mockResolvedValue(base);
const save = spyOn(api, "updateSmtpSettings").mockImplementation(async (values) => ({
  ...base,
  ...values,
}));
const send = spyOn(api, "sendSmtpTest").mockResolvedValue(null);
const replace = spyOn(api, "replaceSmtpPassword").mockResolvedValue(null);
const previous = useAdminStore.getState();
let dom: DomEnv;
let page: Awaited<ReturnType<DomEnv["mount"]>>;
beforeAll(async () => {
  dom = await installStaticMotionDom();
});
async function mount(role: "admin" | "super_admin" = "super_admin") {
  useAdminStore.setState({ role });
  const { default: EmailSettingsPage } = await import("@/pages/admin/settings/email-settings");
  page = await dom.mount(<EmailSettingsPage />);
}
afterEach(async () => {
  await page.unmount();
  page.container.remove();
  useAdminStore.setState(previous, true);
  await i18n.changeLanguage("zh-CN");
  for (const spy of [read, save, send, replace]) spy.mockClear();
});
afterAll(() => {
  for (const spy of [read, save, send, replace]) spy.mockRestore();
  dom.restore();
});
const field = (id: string) => document.querySelector<HTMLInputElement>("#smtp-" + id)!;
const recipient = () =>
  page.container.querySelector<HTMLInputElement>('[aria-label="测试收件邮箱"]')!;
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;
const submit = (form: HTMLFormElement) =>
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
const refresh = () =>
  window.dispatchEvent(
    new CustomEvent("admin-config-changed", { detail: { targets: ["smtp_settings"] } }),
  );

test("测试邮件连续点击只发送一次，重读时保留正在编辑的发件人并同步其他字段", async () => {
  await mount();
  const pending = Promise.withResolvers<null>();
  send.mockReturnValueOnce(pending.promise);
  await dom.type(recipient(), "a@example.com");
  const sendButton = button("发送");
  expect(sendButton.disabled).toBe(false);
  await dom.act(async () => {
    sendButton.click();
    sendButton.click();
  });
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith({ to: "a@example.com" });
  await dom.type(field("from-name"), "云端放映室");
  read.mockResolvedValueOnce({ ...base, host: "smtp2.example.com" });
  await dom.act(async () => {
    pending.resolve(null);
  });
  expect(read).toHaveBeenCalledTimes(2);
  expect(field("from-name").value).toBe("云端放映室");
  expect(field("host").value).toBe("smtp2.example.com");
  expect(recipient().value).toBe("a@example.com");
  expect(button("发送").disabled).toBe(true);
  await dom.click(button("放弃修改"));
  expect(field("from-name").value).toBe(base.from_name);
  expect(field("host").value).toBe("smtp2.example.com");
});

test("配置刷新保留草稿，失败重试不会夹带密码，保存完成后迟到的读取失效", async () => {
  await mount();
  await dom.type(field("from-name"), "  晚霞  ");
  read.mockResolvedValueOnce({ ...base, port: 465, encryption: "tls" });
  await dom.act(async () => {
    refresh();
  });
  expect(field("from-name").value).toBe("  晚霞  ");
  expect(field("port").value).toBe("465");
  const form = field("host").form!;
  save.mockRejectedValueOnce(new Error("offline"));
  await dom.act(async () => {
    submit(form);
    submit(form);
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(page.container.querySelector('[role="alert"]')?.textContent).toContain("保存失败");
  const old = Promise.withResolvers<SmtpSettings>();
  read.mockReturnValueOnce(old.promise);
  await dom.act(async () => {
    refresh();
  });
  await dom.act(async () => {
    submit(form);
  });
  await dom.act(async () => {
    old.resolve(base);
  });
  expect(save.mock.calls[1][0]).toEqual({
    host: base.host,
    username: base.username,
    port: 465,
    encryption: "tls",
    from_name: "晚霞",
    from_address: base.from_address,
    enabled: true,
  });
  expect(field("from-name").value).toBe("晚霞");
  expect(button("保存").disabled).toBe(true);
});

test("密码替换失败清空输入，重试只提交一次，关闭后重新打开使用空白密码框", async () => {
  await mount();
  await dom.click(button("替换密码"));
  const input = field("new-password");
  expect(input?.type).toBe("password");
  expect(input.autocomplete).toBe("new-password");
  await dom.type(input, "demo-only");
  replace.mockRejectedValueOnce(new Error("offline"));
  await dom.act(async () => {
    submit(input.form!);
    submit(input.form!);
  });
  expect(replace).toHaveBeenCalledTimes(1);
  expect(input.value).toBe("");
  expect(document.querySelector('[role="dialog"] [role="alert"]')?.textContent).toContain(
    "重新输入",
  );
  await dom.type(input, "demo-again");
  await dom.act(async () => {
    submit(input.form!);
  });
  expect(replace).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenCalledTimes(2);
  expect(save).not.toHaveBeenCalled();
  await dom.click(button("替换密码"));
  expect(field("new-password").value).toBe("");
});

test("仅有首尾空格不阻止测试，发送失败可以重试，换地址会清除上次回执", async () => {
  await mount();
  await dom.type(field("from-name"), " 米可 ");
  await dom.type(recipient(), "ok@example.com");
  expect(button("发送").disabled).toBe(false);
  send.mockRejectedValueOnce(new Error("offline"));
  await dom.click(button("发送"));
  expect(page.container.querySelector('[role="alert"]')).not.toBeNull();
  await dom.click(button("发送"));
  expect(page.container.textContent).toContain("ok@example.com");
  await dom.type(recipient(), "next@example.com");
  expect(page.container.textContent).not.toContain("ok@example.com");
});

test("免认证设置可使用已保存的连接测试，英文提示本地化，普通管理员只读", async () => {
  read.mockResolvedValueOnce({ ...base, username: "", has_password: false, enabled: false });
  await mount();
  await dom.type(recipient(), "ok@example.com");
  expect(button("发送").disabled).toBe(false);
  await dom.act(async () => {
    await i18n.changeLanguage("en-US");
  });
  await dom.type(field("port"), "77777");
  expect(page.container.textContent).toContain("65,535");
  expect(field("from-name").placeholder).toBe("Miiqo");
  await dom.act(async () => {
    useAdminStore.setState({ role: "admin" });
  });
  expect(field("host").disabled).toBe(true);
  expect(button("Save")).toBeUndefined();
  expect(button("Set password")).toBeUndefined();
  expect(send).not.toHaveBeenCalled();
});

test("关闭服务可分次配置，不接受填写了一半的无效端口或邮箱", async () => {
  read.mockResolvedValueOnce({
    ...base,
    host: "",
    port: 0,
    from_address: "",
    username: "",
    enabled: false,
    has_password: false,
  });
  await mount();
  await dom.type(field("host"), "smtp.example.com");
  expect(button("保存").disabled).toBe(false);
  await dom.type(field("port"), "0");
  expect(button("保存").disabled).toBe(true);
  await dom.type(field("port"), "");
  await dom.type(field("from-address"), "mi@");
  expect(button("保存").disabled).toBe(true);
  await dom.type(field("from-address"), "");
  await dom.click(button("保存"));
  expect(save.mock.calls[0][0]).toMatchObject({ port: 0, enabled: false, from_address: "" });
  await dom.click(field("enabled"));
  expect(button("保存").disabled).toBe(true);
});

test("最近检查时间随界面语言切换，异常日期保留检查结果", async () => {
  const time = "2026-12-27T04:32:00Z";
  const checked = { ...base, last_check_ok: true, last_check_at: time };
  read.mockResolvedValueOnce(checked);
  await mount("admin");
  expect(page.container.textContent).toContain(formatDate(time, "zh-CN"));
  await dom.act(async () => {
    await i18n.changeLanguage("en-US");
  });
  expect(page.container.textContent).toContain(formatDate(time, "en-US"));
  read.mockResolvedValueOnce({ ...checked, last_check_at: "bad" });
  await dom.act(async () => {
    refresh();
  });
  expect(page.container.textContent).not.toContain("Invalid Date");
  expect(page.container.textContent).toContain(i18n.t("admin:email.testPassed"));
});

test("发送失败后只显示一条本次错误，换地址后能看到最近一次脱敏结果", async () => {
  await mount();
  await dom.type(recipient(), "test@example.com");
  const detail = "连接已超时";
  read.mockResolvedValueOnce({
    ...base,
    last_check_at: "2026-12-27T04:32:00Z",
    last_check_ok: false,
    last_check_error: detail,
  });
  send.mockRejectedValueOnce(new ApiError(detail, "TIMEOUT", 0));
  await dom.click(button("发送"));
  expect(page.container.textContent?.split(detail)).toHaveLength(2);
  expect(page.container.querySelector('[role="alert"]')?.textContent).toContain(detail);
  await dom.type(recipient(), "other@example.com");
  expect(page.container.textContent).toContain("最近一次测试失败");
  expect(page.container.textContent).toContain(detail);
});
