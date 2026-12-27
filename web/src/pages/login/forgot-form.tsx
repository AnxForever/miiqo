import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Play, LoaderCircle, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { resetPasswordByEmail, sendForgotPasswordCode } from "@/api/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  codeButtonState,
  mapAuthError,
  validateEmailPassword,
  validateConfirm,
  validateEmail,
} from "@/utils/auth/register-rules";
import { ApiError } from "@/utils/requests/request";

import { AuthField, AUTH_INPUT, AUTH_SUBMIT } from "./auth-field";
import { useEmailCode } from "./use-email-code";
import { PasswordField } from "./password-field";

/**
 * 找回密码：邮箱收验证码 → 设新密码（输两遍，须一致）。成功后回到登录页，不自动登录。
 * 邮箱是否存在不体现在响应里（后端做了防枚举）。
 * 邮箱和验证码都可以改：输错邮箱不必退出重填，冷却结束能直接重发。
 */
export function ForgotForm({
  onDone,
  initialEmail = "",
}: {
  onDone: (email?: string) => void;
  initialEmail?: string;
}) {
  const { t } = useTranslation("auth");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const { emailInput, sending, remaining, switchAddress, isPending, isCurrent, send } =
    useEmailCode(email);

  /** 后端的具体原因优先（验证码错误、弱密码、限频各自不同），没有映射时才用兜底文案 */
  const applyError = (caught: unknown, fallback: string) => {
    if (!(caught instanceof ApiError)) {
      setError(fallback);
      return;
    }
    const hint = mapAuthError(caught.code, caught.message);
    setError(hint?.message || caught.message || fallback);
  };

  const sendCode = () => {
    const bad = validateEmail(email);
    if (submitting.current || bad) {
      if (bad) setError(bad);
      return;
    }
    setError("");
    return send(
      () => sendForgotPasswordCode({ email: email.trim() }),
      () => {
        setCode("");
        toast.success(t("register.codeSent"));
      },
      (error) => applyError(error, t("forgot.sendFailed")),
    );
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current || isPending()) return;
    const passwordError = validateEmailPassword(password);
    if (passwordError) {
      setError(passwordError);
      event.currentTarget.querySelector<HTMLInputElement>("#forgot-password")?.focus();
      return;
    }
    // 两次输入不一致时不发请求：手误输错的密码一旦通过规则就会真的成为新密码，而且验证码已被消耗
    const mismatch = validateConfirm(password, confirm);
    if (mismatch) {
      setError(mismatch);
      return;
    }
    submitting.current = true;
    setLoading(true);
    setError("");
    try {
      await resetPasswordByEmail({ email: email.trim(), code: code.trim(), password });
      if (!isCurrent()) return;
      toast.success(t("forgot.done"));
      onDone(email.trim());
    } catch (caught) {
      if (isCurrent()) applyError(caught, t("forgot.resetFailed"));
    } finally {
      submitting.current = false;
      if (emailInput.current) setLoading(false);
    }
  };

  const codeButton = codeButtonState({
    remaining,
    sending,
    emailValid: validateEmail(email) === null,
  });

  return (
    <form className="mt-4 space-y-3" aria-busy={loading} onSubmit={submit}>
      <AuthField id="forgot-email" label={t("forgot.email")} icon={Mail}>
        <Input
          id="forgot-email"
          ref={emailInput}
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={128}
          placeholder={t("forgot.emailPlaceholder")}
          value={email}
          onChange={(event) => {
            const next = event.target.value.trim();
            if (switchAddress(next)) setCode("");
            setEmail(next);
            setError("");
          }}
          disabled={loading}
          className={AUTH_INPUT}
        />
      </AuthField>

      <AuthField
        id="forgot-code"
        label={t("forgot.code")}
        icon={ShieldCheck}
        action={
          <button
            type="button"
            onClick={() => void sendCode()}
            disabled={codeButton.disabled || loading}
            className="mq-auth-send h-11 rounded-full px-3 text-[13px] tabular-nums"
            aria-busy={sending}
          >
            {codeButton.label}
          </button>
        }
      >
        <Input
          id="forgot-code"
          autoComplete="one-time-code"
          name="code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          required
          minLength={6}
          maxLength={6}
          placeholder={t("forgot.codePlaceholder")}
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError("");
          }}
          disabled={loading || sending}
          className={AUTH_INPUT}
        />
      </AuthField>

      <AuthField id="forgot-password" label={t("forgot.newPassword")} icon={LockKeyhole}>
        <PasswordField
          id="forgot-password"
          name="password"
          autoComplete="new-password"
          required
          maxLength={128}
          placeholder={t("forgot.newPasswordPlaceholder")}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setError("");
          }}
          disabled={loading}
          className={AUTH_INPUT}
        />
      </AuthField>

      <AuthField id="forgot-confirm" label={t("forgot.confirm")} icon={LockKeyhole}>
        {/* 不加 required：留空时用 validateConfirm 的文案提示，与不一致的提示同一处显示 */}
        <PasswordField
          id="forgot-confirm"
          name="confirm"
          autoComplete="new-password"
          maxLength={128}
          placeholder={t("forgot.confirmPlaceholder")}
          value={confirm}
          onChange={(event) => {
            setConfirm(event.target.value);
            setError("");
          }}
          disabled={loading}
          className={AUTH_INPUT}
        />
      </AuthField>

      {error && (
        <p role="alert" className="text-destructive text-center text-sm">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" disabled={loading || sending} className={AUTH_SUBMIT}>
        {loading ? (
          <>
            <LoaderCircle className="size-4 motion-safe:animate-spin" /> {t("forgot.submitting")}
          </>
        ) : (
          <>
            {t("forgot.submit")} <Play aria-hidden className="size-4 fill-current" />
          </>
        )}
      </Button>

      <button
        type="button"
        onClick={() => onDone()}
        className="text-on-stage-muted hover:text-on-stage mx-auto flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-3.5" /> {t("forgot.back")}
      </button>
    </form>
  );
}
