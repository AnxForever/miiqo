import i18n from "i18next";

/** 验证码重发冷却（秒）：与后端同邮箱 60 秒限频一致 */
export const CODE_COOLDOWN_SECONDS = 60;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 注册表单的取值 */
export type RegisterValues = {
  /** 邮箱 */
  email: string;
  /** 邮箱验证码 */
  code: string;
  /** 密码 */
  password: string;
  /** 确认密码 */
  confirm: string;
};

/** 注册表单的字段级错误，没有错误的字段不出现 */
export type RegisterErrors = Partial<Record<keyof RegisterValues, string>>;

/**
 * 校验邮箱格式，登录页和后台测试邮件收件人共用同一条规则
 * @param value 邮箱输入
 * @returns 错误文案；通过返回 null
 */
export function validateEmail(value: string): string | null {
  const email = value.trim();
  if (!email) return i18n.t("auth:rules.emailRequired");
  return EMAIL_PATTERN.test(email) ? null : i18n.t("auth:rules.emailInvalid");
}

/** 注册发码和提交共用服务端声明的域名限制，其他邮箱表单只校验格式。 */
export function validateRegisterEmail(value: string, domain?: string | string[]): string | null {
  const error = validateEmail(value);
  if (error || !domain) return error;
  if (Array.isArray(domain)) {
    const [name, host] = value.trim().toLowerCase().split("@");
    return name && !name.includes("+") && host && domain.includes(host)
      ? null
      : i18n.t("auth:rules.personalEmail");
  }
  return value.trim().toLowerCase().endsWith(`@${domain}`)
    ? null
    : i18n.t("auth:rules.registerEmailDomain", { domain });
}

/** 新密码最短字节数：注册与个人中心改密码共用（设计 docs/design/个人中心 §6.8） */
export const PASSWORD_MIN_BYTES = 8;
/** 新密码最长字节数：bcrypt 只取前 72 字节，超出部分不参与校验 */
export const PASSWORD_MAX_BYTES = 72;

/**
 * 密码按 UTF-8 编码后的字节数：后端 bcrypt 上限按字节算，汉字一个占 3 字节
 * @param value 密码
 * @returns 字节数
 */
export function passwordBytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * 校验新密码：注册和个人中心共用 8 到 72 字节限制，个人中心另校验不能与用户名相同。
 * 弱密码表只在后端，命中时由接口返回 55003。登录不走这里，老账号的 6–7 位密码照常能登录。
 * @param value 密码输入
 * @param username 个人中心传入的现有用户名，注册时省略
 * @returns 错误文案；通过返回 null
 */
export function validatePassword(value: string, username = ""): string | null {
  if (!value) return i18n.t("auth:rules.passwordRequired");
  const bytes = passwordBytes(value);
  if (bytes < PASSWORD_MIN_BYTES) return i18n.t("auth:rules.passwordTooShort");
  if (bytes > PASSWORD_MAX_BYTES) return i18n.t("auth:rules.passwordTooLong");
  const name = username.trim();
  if (name && value.toLowerCase() === name.toLowerCase())
    return i18n.t("auth:rules.passwordSameAsUsername");
  return null;
}

/** 注册和找回接口还会按 Unicode 字符数检查请求体的 min=8。 */
export function validateEmailPassword(value: string): string | null {
  const error = validatePassword(value);
  if (error) return error;
  return Array.from(value).length < 8 ? i18n.t("auth:rules.passwordTooShort") : null;
}

/**
 * 校验确认密码与密码一致
 * @param password 密码
 * @param confirm 确认密码
 * @returns 错误文案；通过返回 null
 */
export function validateConfirm(password: string, confirm: string): string | null {
  if (!confirm) return i18n.t("auth:rules.confirmRequired");
  return password === confirm ? null : i18n.t("auth:rules.confirmMismatch");
}

/**
 * 校验整张注册表单
 * @param values 表单取值
 * @param needCode 是否需要验证码（auth/config 的 email_verify_required）
 * @param emailDomain 当前入口允许的注册邮箱域名
 * @returns 字段级错误；全部通过时为空对象
 */
export function validateRegisterForm(
  values: RegisterValues,
  needCode: boolean,
  emailDomain?: string | string[],
): RegisterErrors {
  const errors: RegisterErrors = {};
  const email = validateRegisterEmail(values.email, emailDomain);
  if (email) errors.email = email;
  if (needCode && !/^\d{6}$/.test(values.code.trim()))
    errors.code = i18n.t("auth:rules.codeInvalid");
  const password = validateEmailPassword(values.password);
  if (password) errors.password = password;
  const confirm = validateConfirm(values.password, values.confirm);
  if (confirm) errors.confirm = confirm;
  return errors;
}

/**
 * 是否存在字段错误
 * @param errors 字段级错误
 */
export function hasRegisterErrors(errors: RegisterErrors): boolean {
  return Object.keys(errors).length > 0;
}

/**
 * 倒计时走一秒，到 0 停住
 * @param remaining 当前剩余秒数
 * @returns 下一秒的剩余秒数
 */
export function nextCountdown(remaining: number): number {
  return Math.max(0, remaining - 1);
}

/**
 * 「发送验证码」按钮的状态：发送中、冷却中、邮箱不合法时都禁用
 * @param input 剩余冷却秒数、是否发送中、邮箱是否合法
 * @returns 是否禁用与按钮文案
 */
export function codeButtonState(input: {
  remaining: number;
  sending: boolean;
  emailValid: boolean;
}): { disabled: boolean; label: string } {
  if (input.sending) return { disabled: true, label: i18n.t("auth:code.sending") };
  if (input.remaining > 0)
    return { disabled: true, label: i18n.t("auth:code.resendIn", { seconds: input.remaining }) };
  return { disabled: !input.emailValid, label: i18n.t("auth:code.send") };
}

/** 登录 / 注册业务错误的就地提示：field 为 form 表示表单级 */
export type AuthErrorHint = {
  /** 提示落在哪个字段，form 表示整张表单 */
  field: keyof RegisterValues | "form";
  /** 提示文案 */
  message: string;
};

/** 新密码过于常见或与用户名相同（个人中心号段，注册与改密码共用） */
export const WEAK_PASSWORD_CODE = 55003;

/**
 * 把后端业务错误码翻译成就地提示。文案与全局 toast 一致，且不泄露额外信息；
 * 其他错误由对应表单提供操作提示。
 * @param code ApiError.code
 * @param message 后端返回的错误文案；55003 同时用于「过于常见」和「与用户名相同」，以后端文案为准
 * @returns 就地提示；不需要就地提示返回 null
 */
export function mapAuthError(code: unknown, message?: string): AuthErrorHint | null {
  switch (code) {
    case 53001:
      return { field: "form", message: i18n.t("auth:errors.registerClosed") };
    case 53002:
      return { field: "email", message: i18n.t("auth:errors.emailTaken") };
    case 53003:
      return { field: "code", message: i18n.t("auth:errors.codeInvalid") };
    case 53004:
      return { field: "form", message: i18n.t("auth:errors.accountDisabled") };
    case WEAK_PASSWORD_CODE:
      return { field: "password", message: message || i18n.t("auth:errors.weakPassword") };
    default:
      return null;
  }
}

/**
 * 注册成功后是否提示「你是首个用户，已成为超级管理员」：以服务端返回的角色为准。
 * 不能用「是否需要验证码」推断——没启用邮件服务或关了验证开关时，所有人都不需要验证码。
 * @param role 注册响应里的角色
 */
export function becameFirstAdmin(role: string | null | undefined): boolean {
  return role === "super_admin";
}
