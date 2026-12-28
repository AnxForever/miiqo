import { useRef, useState, type FormEvent } from "react";
import { Play, LoaderCircle, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { register, sendRegisterCode } from "@/api/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/utils/requests/request";
import { removeToken, setToken } from "@/utils/storage/token";
import {
  becameFirstAdmin,
  codeButtonState,
  hasRegisterErrors,
  mapAuthError,
  validateRegisterEmail,
  validateRegisterForm,
  type RegisterErrors,
  type RegisterValues,
} from "@/utils/auth/register-rules";

import { AuthField, AUTH_INPUT, AUTH_SUBMIT } from "./auth-field";
import { useEmailCode } from "./use-email-code";
import { PasswordField } from "./password-field";

const EMPTY: RegisterValues = { email: "", code: "", password: "", confirm: "" };

/**
 * 注册成功后先保存会话，再根据服务端角色通知页面。
 * @param needCode 是否验证邮箱，由公开配置决定，首个账号免验证
 * @param emailDomain 当前入口允许的注册邮箱域名
 * @param onSuccess 传回是否成为首个超级管理员
 * @param onSignIn 转到登录并带入已注册的邮箱
 * @param resumeDraft 完成注册后继续编辑已有草稿
 * @param onSubmittingChange 注册时锁定表单切换
 */
export function RegisterForm({
  needCode,
  resumeDraft = false,
  emailDomain,
  onSuccess,
  onSignIn,
  onSubmittingChange,
}: {
  needCode: boolean;
  resumeDraft?: boolean;
  emailDomain?: string | string[];
  onSuccess: (firstUser: boolean) => void;
  onSignIn?: (email: string) => void;
  onSubmittingChange?: (busy: boolean) => void;
}) {
  const { t } = useTranslation("auth");
  const [values, setValues] = useState<RegisterValues>(EMPTY);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [formError, setFormError] = useState("");
  const [canSignIn, setCanSignIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const { emailInput, sending, remaining, switchAddress, isPending, isCurrent, send } =
    useEmailCode(values.email);
  const emailError = validateRegisterEmail(values.email, emailDomain);
  const emailExample = typeof emailDomain === "string" ? `you@${emailDomain}` : t("register.email");
  const changeEmail = (input: string) => {
    const email = input.trim();
    if (!switchAddress(email)) {
      setValues((prev) => ({ ...prev, email }));
      return;
    }
    setValues((prev) => ({ ...prev, email, code: "" }));
    setErrors((prev) => ({ ...prev, email: undefined, code: undefined }));
    setCanSignIn(false);
    setFormError("");
  };

  const changeField = (key: "code" | "password" | "confirm", value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({
      ...prev,
      [key]: undefined,
      ...(key === "password" ? { confirm: undefined } : {}),
    }));
    setFormError("");
  };

  const showFailure = (error: unknown, fallback: string) => {
    const api = error instanceof ApiError ? error : null;
    const hint = mapAuthError(api?.code, api?.message);
    if (hint && hint.field !== "form") {
      setErrors((prev) => ({ ...prev, [hint.field]: hint.message }));
      if (hint.field === "email") setCanSignIn(true);
      return;
    }
    setFormError(hint?.message || (api?.code === 10005 && api.message) || fallback);
  };

  const sendCode = () => {
    if (submitting.current || canSignIn || emailError) return;
    setFormError("");
    return send(
      () => sendRegisterCode({ email: values.email }),
      () => {
        setValues((prev) => ({ ...prev, code: "" }));
        setErrors((prev) => ({ ...prev, code: undefined }));
        toast.success(t("register.codeSent"));
      },
      (error) => showFailure(error, t("register.sendFailed")),
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current || isPending() || canSignIn) return;
    setFormError("");
    const next = validateRegisterForm(values, needCode, emailDomain);
    setErrors(next);
    if (hasRegisterErrors(next)) {
      const invalid = event.currentTarget.elements.namedItem(Object.keys(next)[0]);
      if (invalid instanceof HTMLInputElement) invalid.focus();
      return;
    }
    submitting.current = true;
    setLoading(true);
    onSubmittingChange?.(true);
    try {
      const result = await register({
        email: values.email,
        password: values.password,
        ...(needCode ? { code: values.code } : {}),
      });
      if (!isCurrent()) return;
      try {
        setToken(result.token, result.expire_at, result.role);
      } catch {
        removeToken();
        setCanSignIn(true);
        setErrors({ email: t("register.sessionFailed") });
        return;
      }
      onSuccess(becameFirstAdmin(result.role));
    } catch (error) {
      if (isCurrent()) showFailure(error, t("register.failed"));
    } finally {
      submitting.current = false;
      if (emailInput.current) {
        setLoading(false);
        onSubmittingChange?.(false);
      }
    }
  };

  const codeButton = codeButtonState({
    remaining,
    sending,
    emailValid: emailError === null,
  });

  return (
    <form className="space-y-3" onSubmit={handleSubmit} noValidate aria-busy={loading}>
      <AuthField
        id="reg-email"
        label={t("register.email")}
        labelAction={
          emailDomain &&
          !errors.email && (
            <span
              id="reg-domain"
              className="min-w-0 text-right text-xs leading-relaxed wrap-anywhere text-[color:var(--faint)]"
            >
              {typeof emailDomain === "string"
                ? t("register.domainHint", { domain: emailDomain })
                : t("register.personalHint")}
            </span>
          )
        }
        icon={Mail}
        error={
          errors.email && (
            <>
              {errors.email}
              {canSignIn && onSignIn && (
                <button
                  type="button"
                  className="mq-auth-link ml-1 min-h-8 px-2 font-medium underline underline-offset-4"
                  onClick={() => onSignIn(values.email)}
                >
                  {t("register.signIn")}
                </button>
              )}
            </>
          )
        }
      >
        <Input
          ref={emailInput}
          id="reg-email"
          name="email"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="email"
          required
          placeholder={emailExample}
          value={values.email}
          onChange={(event) => changeEmail(event.target.value)}
          onBlur={() => {
            if (values.email && emailError) setErrors((prev) => ({ ...prev, email: emailError }));
          }}
          disabled={loading}
          aria-invalid={!!errors.email}
          aria-describedby={
            errors.email ? "reg-email-error" : emailDomain ? "reg-domain" : undefined
          }
          className={AUTH_INPUT}
        />
      </AuthField>
      {needCode && (
        <AuthField
          id="reg-code"
          label={t("register.code")}
          icon={ShieldCheck}
          error={errors.code}
          action={
            <Button
              type="button"
              variant="outline"
              className="mq-auth-send h-11 rounded-full px-3 text-[13px] tabular-nums"
              disabled={codeButton.disabled || loading || canSignIn}
              aria-busy={sending}
              onClick={sendCode}
            >
              {codeButton.label}
            </Button>
          }
        >
          <Input
            id="reg-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            placeholder={t("register.codePlaceholder")}
            value={values.code}
            onChange={(event) =>
              changeField("code", event.target.value.replace(/\D/g, "").slice(0, 6))
            }
            disabled={loading || sending}
            aria-invalid={!!errors.code}
            aria-describedby={errors.code ? "reg-code-error" : undefined}
            className={AUTH_INPUT + " tabular-nums"}
          />
        </AuthField>
      )}
      <AuthField
        id="reg-password"
        label={t("register.password")}
        icon={LockKeyhole}
        error={errors.password}
      >
        <PasswordField
          id="reg-password"
          name="password"
          autoComplete="new-password"
          required
          maxLength={128}
          placeholder={t("register.passwordPlaceholder")}
          value={values.password}
          onChange={(event) => changeField("password", event.target.value)}
          disabled={loading}
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? "reg-password-error" : undefined}
          className={AUTH_INPUT}
        />
      </AuthField>
      <AuthField
        id="reg-confirm"
        label={t("register.confirm")}
        icon={LockKeyhole}
        error={errors.confirm}
      >
        <PasswordField
          id="reg-confirm"
          name="confirm"
          autoComplete="new-password"
          required
          maxLength={128}
          placeholder={t("register.confirmPlaceholder")}
          value={values.confirm}
          onChange={(event) => changeField("confirm", event.target.value)}
          disabled={loading}
          aria-invalid={!!errors.confirm}
          aria-describedby={errors.confirm ? "reg-confirm-error" : undefined}
          className={AUTH_INPUT}
        />
      </AuthField>

      {formError && (
        <p role="alert" className="text-destructive text-center text-sm wrap-anywhere">
          {formError}
        </p>
      )}

      <Button
        type="submit"
        size="lg"
        disabled={loading || sending || canSignIn}
        className={AUTH_SUBMIT}
      >
        {loading ? (
          <>
            <LoaderCircle className="size-4 motion-safe:animate-spin" /> {t("register.submitting")}
          </>
        ) : (
          <>
            {t(resumeDraft ? "stage.joinAndResume" : "register.submit")}{" "}
            <Play aria-hidden className="size-4 fill-current" />
          </>
        )}
      </Button>
    </form>
  );
}
