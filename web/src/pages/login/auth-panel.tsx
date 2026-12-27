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
import { Clapperboard, Play, LoaderCircle, LockKeyhole, UserRound } from "lucide-react";

import type { AuthConfig } from "@/api/auth";
import { Notice } from "@/components/admin-ui/notice";
import { Segmented } from "@/components/home/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useComposerStore } from "@/store/composer";
import { DURATION, EASE_OUT_CSS, ms } from "@/lib/motion";

import { AuthField, AUTH_INPUT, AUTH_SUBMIT } from "./auth-field";
import { ForgotForm } from "./forgot-form";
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
}: {
  mode: AuthMode;
  config: AuthConfig | null;
  /** 后台是否开放了注册：关闭时不显示注册入口 */
  registerOpen: boolean;
  /** 带着 ?tab=register 来但注册没开：登录表单上方提示 */
  registerClosedHint: boolean;
  /** 目标为创作台时才显示当前草稿。 */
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
  onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
  onRegistered: (firstUser: boolean) => void;
}) {
  const { t } = useTranslation("auth");
  const draft = useComposerStore((state) => state.text.trim());
  const refCount = useComposerStore((state) => state.refs.length);
  const showDraft = resumeDraft && mode !== "forgot" && (draft.length > 0 || refCount > 0);
  const [registering, setRegistering] = useState(false);
  const loginPending = useRef(false);
  const passwordInput = useRef<HTMLInputElement>(null);
  const focusPassword = useRef(false);

  const signInWithEmail = (email: string) => {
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
  }, [mode]);

  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || loginPending.current) return;
    loginPending.current = true;
    try {
      await onSubmit(event);
    } finally {
      loginPending.current = false;
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <fieldset
        className="mq-auth min-w-0"
        style={authMotion}
        disabled={loading || registering}
        onKeyDown={switchTab}
      >
        {registerOpen && mode !== "forgot" && (
          <Segmented<AuthMode>
            variant="chrome"
            label={t("login.modeLabel")}
            value={mode}
            onChange={onModeChange}
            className="mt-4 flex w-full *:flex-1"
            options={[
              { value: "login", label: t("login.modeLogin") },
              { value: "register", label: t("login.modeRegister") },
            ]}
          />
        )}

        {showDraft && (
          <div data-slot="auth-draft" className="mq-auth-draft">
            <Clapperboard aria-hidden className="size-5 shrink-0" />
            <div className="min-w-0">
              <span>{t(mode === "register" ? "stage.draftRegister" : "stage.draftLogin")}</span>
              <p dir="auto" className="truncate">
                {draft || t("stage.refs", { count: refCount })}
              </p>
            </div>
          </div>
        )}
        {mode === "login" ? (
          <>
            {registerClosedHint && (
              <Notice tone="warning" className="mt-4">
                {t("login.registerClosed")}
              </Notice>
            )}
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
          </>
        ) : mode === "forgot" ? (
          <ForgotForm
            onDone={(email) => (email ? signInWithEmail(email) : onModeChange("login"))}
          />
        ) : (
          <div className="mt-4">
            <RegisterForm
              needCode={config?.email_verify_required ?? true}
              emailDomain={config?.register_email_domain}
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
