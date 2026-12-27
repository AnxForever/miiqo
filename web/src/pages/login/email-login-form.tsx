import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, Mail, Play, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";

import { loginWithEmail, sendLoginCode, type LoginResponse } from "@/api/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { codeButtonState, validateEmail } from "@/utils/auth/register-rules";
import { ApiError } from "@/utils/requests/request";

import { AUTH_INPUT, AUTH_SUBMIT, AuthField } from "./auth-field";
import { useEmailCode } from "./use-email-code";

/** 先确认地址再显示登录码。返回已发过码的地址时保留输入入口和对应的冷却时间。 */
export function EmailLoginForm({
  email,
  onEmailChange,
  onSubmit,
  onClearError,
  deadlines,
  loading,
  error,
  resumeDraft,
}: {
  email: string;
  onEmailChange: (email: string) => void;
  onSubmit: (request: () => Promise<LoginResponse>) => void | Promise<void>;
  onClearError: () => void;
  deadlines: Map<string, number>;
  loading: boolean;
  error: string;
  resumeDraft: boolean;
}) {
  const { t } = useTranslation("auth");
  const codeInput = useRef<HTMLInputElement>(null);
  const address = email.trim().toLowerCase();
  const [code, setCode] = useState("");
  const [sendError, setSendError] = useState("");
  const [touched, setTouched] = useState(false);
  const { emailInput, switchAddress, sending, remaining, send, isPending } = useEmailCode(
    email,
    deadlines,
  );
  const [sent, setSent] = useState(() => deadlines.has(address));
  const invalid = validateEmail(email);
  const button = codeButtonState({ remaining, sending, emailValid: !invalid });
  const focusCode = useRef(false);

  useLayoutEffect(() => {
    emailInput.current?.focus();
  }, [emailInput]);
  useLayoutEffect(() => {
    if (!sending && focusCode.current) {
      focusCode.current = false;
      codeInput.current?.focus();
    }
  }, [sending, sent]);

  function changeAddress(value: string) {
    if (switchAddress(value)) {
      setCode("");
      setSent(deadlines.has(value.trim().toLowerCase()));
      setTouched(false);
      setSendError("");
      onClearError();
    }
    onEmailChange(value);
  }
  function requestCode() {
    if (button.disabled || loading) return;
    setSendError("");
    onClearError();
    void send(
      () => sendLoginCode(address),
      () => {
        setCode("");
        focusCode.current = true;
        setSent(true);
      },
      (reason) => {
        setSendError(
          reason instanceof ApiError && reason.message ? reason.message : t("register.sendFailed"),
        );
      },
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || isPending() || invalid) return;
    if (!sent) {
      requestCode();
      return;
    }
    if (code.length === 6) void onSubmit(() => loginWithEmail(address, code));
  }

  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={submit}
      noValidate
      aria-busy={loading || sending}
      aria-describedby={error || sendError ? "login-error" : undefined}
    >
      <AuthField
        id="login-email"
        label={t("register.email")}
        icon={Mail}
        error={touched && email ? invalid : null}
      >
        <Input
          ref={emailInput}
          type="email"
          id="login-email"
          name="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={email}
          required
          maxLength={128}
          placeholder={t("login.emailPlaceholder")}
          disabled={loading}
          onChange={(event) => changeAddress(event.target.value)}
          onBlur={() => setTouched(true)}
          aria-invalid={touched && !!email && !!invalid}
          aria-describedby={touched && email && invalid ? "login-email-error" : undefined}
          className={AUTH_INPUT}
        />
      </AuthField>
      {sent && (
        <AuthField
          id="login-code"
          label={t("register.code")}
          icon={ShieldCheck}
          action={
            <Button
              type="button"
              variant="outline"
              className="mq-auth-send h-11 rounded-full px-3 text-[13px] tabular-nums"
              aria-busy={sending}
              disabled={loading || button.disabled}
              onClick={requestCode}
            >
              {button.label}
            </Button>
          }
        >
          <Input
            id="login-code"
            name="code"
            ref={codeInput}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            placeholder={t("register.codePlaceholder")}
            value={code}
            disabled={loading || sending}
            aria-invalid={!!error}
            aria-describedby={error || sendError ? "login-error" : "login-sent"}
            onChange={(event) => {
              setSendError("");
              setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
              onClearError();
            }}
            className={AUTH_INPUT + " tabular-nums"}
          />
        </AuthField>
      )}
      {error || sendError ? (
        <p
          id="login-error"
          role="alert"
          className="text-destructive text-center text-sm wrap-anywhere"
        >
          {error || sendError}
        </p>
      ) : (
        sent && (
          <p
            id="login-sent"
            role="status"
            className="text-muted-foreground text-center text-xs leading-5"
          >
            {t("login.codeSent")}
          </p>
        )
      )}
      <Button
        type="submit"
        size="lg"
        disabled={loading || sending || (sent ? code.length !== 6 : button.disabled)}
        className={AUTH_SUBMIT}
      >
        {loading || sending ? (
          <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
        ) : sent ? (
          <Play aria-hidden className="size-4 fill-current" />
        ) : (
          <Mail aria-hidden />
        )}
        {loading
          ? t("login.submitting")
          : sent
            ? t(resumeDraft ? "stage.resume" : "login.submit")
            : button.label}
      </Button>
    </form>
  );
}
