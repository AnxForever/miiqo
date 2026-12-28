import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { MotionConfig } from "motion/react";
import { useTranslation } from "react-i18next";
import { Play, LoaderCircle, LockKeyhole, Mail, UserRound } from "lucide-react";

import type { AuthConfig, LoginResponse } from "@/api/auth";
import { DialogTitle } from "@/components/ui/dialog";
import { Notice } from "@/components/admin-ui/notice";
import { Segmented } from "@/components/home/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useComposerStore } from "@/store/composer";
import { DURATION, EASE_OUT_CSS, ms } from "@/lib/motion";

import { AuthField, AUTH_INPUT, AUTH_SUBMIT } from "./auth-field";
import { EmailEntry } from "./email-entry";
import { EmailLoginForm } from "./email-login-form";
import { ForgotForm } from "./forgot-form";
import { GoogleSignIn } from "./google-sign-in";
import { PasswordField } from "./password-field";
import { RegisterForm } from "./register-form";
import "./auth.css";

/** 卡片里的三种表单：登录、注册、找回密码 */
export type AuthMode = "login" | "register" | "forgot";

const authMotion = {
  "--auth-fast": ms(DURATION.fast),
  "--auth-ease": EASE_OUT_CSS,
} as CSSProperties;

/** 只处理分段按钮上的方向键，输入框内仍可用方向键移动光标。 */
function switchTab(event: KeyboardEvent<HTMLFieldSetElement>) {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement) || target.getAttribute("role") !== "tab") return;
  const tabs = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  let next: HTMLButtonElement;
  switch (event.key) {
    case "Home":
      next = tabs[0];
      break;
    case "End":
      next = tabs[1];
      break;
    case "ArrowLeft":
    case "ArrowRight":
      next = target === tabs[0] ? tabs[1] : tabs[0];
      break;
    default:
      return;
  }
  event.preventDefault();
  next.focus();
  next.click();
}

/** 登录请求由页面处理，注册表单按配置验证邮箱，提交期间锁定模式切换。 */
export function AuthPanel({
  mode,
  config,
  registerOpen,
  registerClosedHint,
  resumeDraft = false,
  username,
  password,
  loading,
  loginError,
  onModeChange,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
  onRegistered,
  onPendingChange,
}: {
  mode: AuthMode;
  config: AuthConfig | null;
  /** 后台是否开放了注册：关闭时不显示注册入口 */
  registerOpen: boolean;
  /** 带着 ?tab=register 来但注册没开：登录表单上方提示 */
  registerClosedHint: boolean;
  /** 目标为创作台时才提示继续创作。 */
  resumeDraft?: boolean;
  username: string;
  password: string;
  /** 登录请求进行中 */
  loading: boolean;
  /** 登录失败的就地提示，空串表示没有 */
  loginError: string;
  onModeChange: (mode: AuthMode) => void;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (request?: () => Promise<LoginResponse>) => void | Promise<void>;
  onRegistered: (firstUser: boolean) => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const { t } = useTranslation("auth");
  const hasDraft = useComposerStore((state) => !!state.text.trim() || state.refs.length > 0);
  const showDraft = resumeDraft && hasDraft;
  const [registering, setRegistering] = useState(false);
  const [useCode, setUseCode] = useState(false);
  const unified = config?.email_entry_enabled === true;
  const [usePassword, setUsePassword] = useState(false);
  const emailLogin = !unified && useCode && config?.email_login_enabled;
  const [deadlines] = useState(() => new Map<string, number>());
  /** 仅本次弹窗有效。切到密码登录再回来时，已消费的验证码无需重填。 */
  const [verifiedEmails] = useState(() => new Map<string, { ticket: string; expires: number }>());
  const loginPending = useRef(false);
  const passwordInput = useRef<HTMLInputElement>(null);
  const focusPassword = useRef(false);

  const switchLogin = () => {
    onModeChange("login");
    onPasswordChange("");
    if (!emailLogin && !username.includes("@")) onUsernameChange("");
    setUseCode(!useCode);
    focusPassword.current = !!emailLogin && !!username;
  };

  const signInWithEmail = (email: string) => {
    if (unified) setUsePassword(true);
    onUsernameChange(email);
    onPasswordChange("");
    focusPassword.current = true;
    onModeChange("login");
  };

  useLayoutEffect(() => {
    if (mode === "login" && focusPassword.current) {
      focusPassword.current = false;
      passwordInput.current?.focus();
    }
  }, [mode, emailLogin, usePassword]);

  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || loginPending.current) return;
    loginPending.current = true;
    try {
      await onSubmit();
    } finally {
      loginPending.current = false;
    }
  };

  if (unified && mode !== "forgot" && !usePassword) {
    return (
      <fieldset className="mq-auth min-w-0" style={authMotion} disabled={loading}>
        <EmailEntry
          config={config}
          email={username}
          onEmailChange={onUsernameChange}
          onSubmit={onSubmit}
          onRegistered={onRegistered}
          onPendingChange={onPendingChange ?? setRegistering}
          deadlines={deadlines}
          verifiedEmails={verifiedEmails}
          busy={loading || registering}
          resumeDraft={showDraft}
          loginError={loginError}
          clearError={() => onModeChange("login")}
          onPassword={() => {
            setUsePassword(true);
            onModeChange("login");
            focusPassword.current = !!username;
          }}
        />
      </fieldset>
    );
  }
  return (
    <MotionConfig reducedMotion="user">
      <fieldset
        className="mq-auth min-w-0"
        style={authMotion}
        disabled={loading || registering}
        onKeyDown={switchTab}
      >
        {unified && mode === "login" && (
          <DialogTitle className="mq-entry-title">{t("card.login")}</DialogTitle>
        )}
        {!unified && registerOpen && mode !== "forgot" && (
          <Segmented<AuthMode>
            variant="chrome"
            label={t("login.modeLabel")}
            value={mode}
            onChange={(next) => {
              if (next !== mode) setUseCode(false);
              onModeChange(next);
            }}
            className="mt-4 flex w-full *:flex-1"
            options={[
              { value: "login", label: t("login.modeLogin") },
              { value: "register", label: t("login.modeRegister") },
            ]}
          />
        )}

        {mode === "login" ? (
          <>
            {registerClosedHint && (
              <Notice tone="warning" className="mt-4">
                {t("login.registerClosed")}
              </Notice>
            )}
            {emailLogin ? (
              <EmailLoginForm
                email={username}
                onEmailChange={onUsernameChange}
                onSubmit={onSubmit}
                onClearError={() => onModeChange("login")}
                loading={loading}
                error={loginError}
                deadlines={deadlines}
                resumeDraft={showDraft}
              />
            ) : (
              <form
                className="mt-4 space-y-3"
                onSubmit={submitLogin}
                aria-busy={loading}
                aria-describedby={loginError ? "login-error" : undefined}
              >
                <AuthField id="username" label={t("stage.account")} icon={UserRound}>
                  <Input
                    id="username"
                    name="username"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    minLength={3}
                    maxLength={128}
                    placeholder={t("login.username")}
                    value={username}
                    onChange={(event) => onUsernameChange(event.target.value)}
                    onBlur={(event) => onUsernameChange(event.target.value.trim())}
                    disabled={loading}
                    className={AUTH_INPUT}
                  />
                </AuthField>
                <AuthField
                  id="password"
                  label={t("login.password")}
                  icon={LockKeyhole}
                  labelAction={
                    <button
                      type="button"
                      onClick={() => onModeChange("forgot")}
                      disabled={loading}
                      className="mq-auth-link mq-auth-forgot"
                    >
                      {t("login.forgot")}
                    </button>
                  }
                >
                  <PasswordField
                    ref={passwordInput}
                    id="password"
                    name="password"
                    autoComplete="current-password"
                    required
                    minLength={6}
                    maxLength={128}
                    placeholder={t("stage.enterPassword")}
                    value={password}
                    onChange={(event) => onPasswordChange(event.target.value)}
                    disabled={loading}
                    className={AUTH_INPUT}
                  />
                </AuthField>

                {loginError && (
                  <p
                    id="login-error"
                    role="alert"
                    className="text-destructive text-center text-sm wrap-anywhere"
                  >
                    {loginError}
                  </p>
                )}

                <Button type="submit" size="lg" disabled={loading} className={AUTH_SUBMIT}>
                  {loading ? (
                    <>
                      <LoaderCircle className="size-4 motion-safe:animate-spin" />{" "}
                      {t("login.submitting")}
                    </>
                  ) : (
                    <>
                      {t(showDraft ? "stage.resume" : "login.submit")}{" "}
                      <Play aria-hidden className="size-4 fill-current" />
                    </>
                  )}
                </Button>
              </form>
            )}
            {unified ? (
              <Button
                type="button"
                variant="outline"
                className="mq-auth-method mt-3 h-11 w-full rounded-full"
                onClick={() => {
                  onPasswordChange("");
                  if (!username.includes("@")) onUsernameChange("");
                  onModeChange("login");
                  setUsePassword(false);
                }}
              >
                <Mail aria-hidden />
                {t("entry.continue")}
              </Button>
            ) : (
              config?.email_login_enabled && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={switchLogin}
                  className="mq-auth-method mt-3 h-11 w-full rounded-full"
                >
                  {emailLogin ? <LockKeyhole aria-hidden /> : <Mail aria-hidden />}
                  {t(emailLogin ? "login.usePassword" : "login.useEmail")}
                </Button>
              )
            )}
            {!unified && config?.google_client_id && !emailLogin && (
              <GoogleSignIn clientId={config.google_client_id} onSubmit={onSubmit} busy={loading} />
            )}
          </>
        ) : mode === "forgot" ? (
          <ForgotForm
            initialEmail={username.includes("@") ? username : ""}
            onDone={(email) => (email ? signInWithEmail(email) : onModeChange("login"))}
          />
        ) : (
          <div className="mt-4">
            <RegisterForm
              resumeDraft={showDraft}
              needCode={config?.email_verify_required ?? true}
              emailDomain={config?.register_email_domain ?? config?.register_email_domains}
              onSuccess={onRegistered}
              onSignIn={signInWithEmail}
              onSubmittingChange={setRegistering}
            />
          </div>
        )}
      </fieldset>
    </MotionConfig>
  );
}
