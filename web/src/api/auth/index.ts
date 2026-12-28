import service from "@/utils/requests/service";

/** 登录请求参数 */
export interface LoginRequest {
  /** 登录账号 */
  username: string;
  /** 登录密码 */
  password: string;
}

/** 登录响应 */
export interface LoginResponse {
  /** 登录令牌（JWT） */
  token: string;
  /** 令牌过期时间戳 */
  expire_at: number;
  /** 账号角色：user / admin / super_admin */
  role: string;
}

/** 登录页注册相关的公开配置 */
export interface AuthConfig {
  /** 是否开放注册；为 false 时登录页不显示注册入口 */
  register_enabled: boolean;
  /** 仅已启用登录验证码的服务返回 true。 */
  email_login_enabled?: boolean;
  /** 可从同一邮箱入口验证现有或新账号。 */
  email_entry_enabled?: boolean;
  /** 当前入口允许的 Google 网页客户端，未配置时省略。 */
  google_client_id?: string;
  /** 注册是否需要邮箱验证码；false 表示全新环境的首个账号，免验证 */
  email_verify_required: boolean;
  /** 当前站点注册允许的邮箱域名，省略时不限。 */
  register_email_domain?: string;
  /** 公用注册域名列表，既有用户登录不受影响。 */
  register_email_domains?: string[];
}

/** 注册请求参数 */
export interface RegisterRequest {
  /** 邮箱 */
  email: string;
  /** 密码 */
  password: string;
  /** 邮箱验证码；email_verify_required 为 false 时可省略 */
  code?: string;
  /** 新邮箱已验证的单次注册凭据，和验证码互斥。 */
  registration_ticket?: string;
}

/** 注册响应：与登录一致，注册即登录 */
export type RegisterResponse = LoginResponse;

/**
 * 用户登录
 * @param data 登录账号和密码
 * @returns 登录令牌及过期时间
 */
export const login = (data: LoginRequest) => service.post<LoginResponse>("/auth/login", data);

/**
 * 请求一次性登录码。已验证的注册邮箱会收到邮件。
 * @param email 登录邮箱
 */
export const sendLoginCode = (email: string) =>
  service.post<null>("/auth/login/code", { email }, { silent: true });

/**
 * 通过登录码创建网页会话。
 * @param email 登录邮箱
 * @param code 六位登录码
 * @returns 登录令牌、过期时间与角色
 */
export const loginWithEmail = (email: string, code: string) =>
  service.post<LoginResponse>("/auth/login/email", { email, code }, { silent: true });

/**
 * 请求邮箱验证。服务端在验证完成前不披露账号状态。
 * @param email 接收本次验证码的邮箱
 */
export const sendEntryCode = (email: string) =>
  service.post<null>("/auth/email/code", { email }, { silent: true });

/** 邮箱验证后，老用户获取会话，新用户只拿到一次性注册凭据。 */
type EmailEntryResult =
  | { session: LoginResponse; registration_ticket?: never }
  | { registration_ticket: string; session?: never };

/**
 * 确认当前邮箱的使用权。
 * @param email 输入的地址
 * @param code 邮件中的六位数字
 * @returns 登录会话或一次性注册凭据
 */
export const verifyEntryCode = (email: string, code: string) =>
  service.post<EmailEntryResult>("/auth/email/verify", { email, code }, { silent: true });

/**
 * 用官方按钮返回的凭证换取米可会话。
 * @param credential Google ID token
 * @param nonce 当前登录弹窗的随机数
 * @returns 登录令牌、过期时间与角色
 */
export const loginWithGoogle = (credential: string, nonce: string) =>
  service.post<LoginResponse>("/auth/login/google", { credential, nonce }, { silent: true });

/**
 * 注册页配置：决定是否显示注册入口、是否需要验证码
 * @returns 注册开关与是否需要邮箱验证码
 */
export const getAuthConfig = () =>
  service.get<AuthConfig>("/auth/config", undefined, { timeout: 6000, silent: true });

/**
 * 发送注册验证码（同邮箱 60 秒内限一次）
 * @param data 接收验证码的邮箱
 */
export const sendRegisterCode = (data: { email: string }) =>
  service.post<null>("/auth/register/code", data);

/**
 * 注册时分配独立的 Kule 账号标识。标识不含邮箱信息，显示昵称由用户在个人主页编辑。
 * @param data 邮箱、密码与验证码
 * @returns 登录令牌、过期时间与角色
 */
export const register = (data: RegisterRequest) => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return service.post<RegisterResponse>(
    "/auth/register",
    { ...data, username: "miiqo_" + suffix },
    { silent: !!data.registration_ticket },
  );
};

/**
 * 发送找回密码验证码（同邮箱 60 秒内限一次）
 * @param data 接收验证码的邮箱
 */
export const sendForgotPasswordCode = (data: { email: string }) =>
  service.post<null>("/auth/forgot-password/code", data);

/**
 * 用邮箱验证码设置新密码；成功后不返回 token，前端回登录页用新密码登录
 * @param data 邮箱、验证码与新密码
 */
export const resetPasswordByEmail = (data: { email: string; code: string; password: string }) =>
  service.post<null>("/auth/forgot-password/reset", data);
