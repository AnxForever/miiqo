import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, CheckCircle2, LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  register,
  sendEntryCode,
  verifyEntryCode,
  type AuthConfig,
  type LoginResponse,
} from "@/api/auth";
import { Button } from "@/components/ui/button";
import { DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  mapAuthError,
  validateEmail,
  validateEmailPassword,
  validateRegisterEmail,
} from "@/utils/auth/register-rules";
import { ApiError } from "@/utils/requests/request";
import { removeToken, setToken } from "@/utils/storage/token";

import { AuthField, AUTH_INPUT, AUTH_SUBMIT } from "./auth-field";
import { GoogleSignIn } from "./google-sign-in";
import { PasswordField } from "./password-field";
import { useEmailCode } from "./use-email-code";

/** 邮箱入口。只有验证后服务端返回的凭据才能打开创建账号这一步。 */
export function EmailEntry({
  signingUp,
  modes,
  config,
  email,
  onEmailChange,
  deadlines,
  verifiedEmails,
  onPassword,
  onSubmit,
  onRegistered,
  onPendingChange,
  loginError,
  clearError,
  busy,
  resumeDraft,
}: {
  signingUp: boolean;
  modes: ReactNode;
  config: AuthConfig;
  email: string;
  onEmailChange: (email: string) => void;
  deadlines: Map<string, number>;
  verifiedEmails: Map<string, { ticket: string; expires: number }>;
  onPassword: () => void;
  onSubmit: (request: () => Promise<LoginResponse>) => void | Promise<void>;
  onRegistered: (first: boolean) => void;
  onPendingChange: (busy: boolean) => void;
  loginError: string;
  clearError: () => void;
  busy: boolean;
  resumeDraft: boolean;
}) {
  const { t } = useTranslation("auth");
  const address = email.trim().toLowerCase();
  const { emailInput, send, remaining, sending, switchAddress, isPending, isCurrent } =
    useEmailCode(email, deadlines);
  const [sent, setSent] = useState(false);
  const [ticket, setTicket] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [invalidEmail, setInvalidEmail] = useState(false);
  const verifying = useRef(false);
  const codeInput = useRef<HTMLInputElement>(null);
  const secretInput = useRef<HTMLInputElement>(null);
  const step = ticket ? "create" : sent ? "verify" : "email";
  const invalid = signingUp
    ? validateRegisterEmail(
        email,
        config.register_email_domain ||
          (config.register_email_domains?.length ? config.register_email_domains : undefined),
      )
    : validateEmail(email);
  const errorText = error || loginError;
  const wasEditing = useRef(false);

  useLayoutEffect(() => {
    if (busy || sending) return;
    if (step === "verify") codeInput.current?.focus();
    else if (step === "create") secretInput.current?.focus();
    else if (wasEditing.current) {
      emailInput.current?.focus();
      emailInput.current?.select();
      wasEditing.current = false;
    }
  }, [busy, emailInput, sending, step]);

  function resetError() {
    setError("");
    if (loginError) clearError();
  }
  function edit() {
    if (busy || sending) return;
    wasEditing.current = true;
    setTicket("");
    setCode("");
    setSecret("");
    resetError();
    setSent(false);
  }
  function fail(reason: unknown, fallback: string) {
    if (reason instanceof ApiError) {
      setError(mapAuthError(reason.code, reason.message)?.message || reason.message || fallback);
    } else setError(fallback);
  }

  function request() {
    if (busy || isPending()) return;
    if (invalid) {
      setInvalidEmail(true);
      emailInput.current?.focus();
      return;
    }
    resetError();
    const verified = verifiedEmails.get(address);
    if (verified && verified.expires > Date.now()) {
      setTicket(verified.ticket);
      return;
    }
    if (remaining > 0) {
      setSent(true);
      return;
    }
    void send(
      () => sendEntryCode(address),
      () => {
        setCode("");
        setSent(true);
      },
      (reason) => fail(reason, t("register.sendFailed")),
    );
  }

  async function finish(digits: string) {
    if (busy || isPending() || verifying.current || !isCurrent()) return;
    if (ticket) {
      const reason = validateEmailPassword(secret);
      if (reason) {
        setError(reason);
        secretInput.current?.focus();
        return;
      }
    } else if (digits.length !== 6) {
      setError(t("rules.codeInvalid"));
      return;
    }
    verifying.current = true;
    onPendingChange(true);
    resetError();
    try {
      if (!ticket) {
        const result = await verifyEntryCode(address, digits);
        if (!isCurrent()) return;
        if (result.session) {
          const session = result.session;
          await onSubmit(async () => session);
        } else if (result.registration_ticket) {
          verifiedEmails.set(address, {
            ticket: result.registration_ticket,
            expires: Date.now() + 600000,
          });
          setTicket(result.registration_ticket);
          setCode("");
        } else setError(t("common:request.failed"));
        return;
      }
      const session = await register({
        email: address,
        password: secret,
        registration_ticket: ticket,
      });
      if (!isCurrent()) return;
      verifiedEmails.delete(address);
      try {
        setToken(session.token, session.expire_at, session.role);
      } catch {
        removeToken();
        setTicket("");
        setSecret("");
        setSent(false);
        setError(t("register.sessionFailed"));
        return;
      }
      onRegistered(session.role === "super_admin");
    } catch (reason) {
      if (!isCurrent()) return;
      if (
        ticket &&
        reason instanceof ApiError &&
        [53001, 53002, 53003].includes(Number(reason.code))
      ) {
        setTicket("");
        setSecret("");
        setSent(false);
        verifiedEmails.delete(address);
        deadlines.delete(address);
        setError(reason.code === 53003 ? t("entry.expired") : reason.message);
        return;
      }
      if (!ticket) setCode("");
      fail(reason, t(ticket ? "register.failed" : "common:request.failed"));
    } finally {
      verifying.current = false;
      onPendingChange(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === "email") request();
    else void finish(code);
  }

  const title = t(
    step === "email"
      ? signingUp
        ? "card.register"
        : config.register_enabled
          ? "entry.welcome"
          : "card.login"
      : step === "verify"
        ? "entry.check"
        : "entry.create",
  );
  const action =
    step === "email"
      ? t(signingUp ? "entry.signupCode" : "entry.continue")
      : step === "create"
        ? t(resumeDraft ? "stage.joinAndResume" : "entry.create")
        : t(resumeDraft ? "stage.resume" : "entry.verify");
  return (
    <>
      <DialogTitle className="mq-entry-title" aria-live="polite">
        {title}
      </DialogTitle>
      {step === "email" && modes && (
        <fieldset className="min-w-0" disabled={busy || sending}>
          {modes}
        </fieldset>
      )}
      <form
        onSubmit={submit}
        noValidate
        className="mq-entry-form space-y-4"
        aria-busy={busy || sending}
        aria-describedby={errorText ? "entry-error" : undefined}
      >
        <div hidden={step !== "email"}>
          <AuthField
            label={t("register.email")}
            icon={Mail}
            id="entry-email"
            error={invalidEmail ? invalid : null}
          >
            <Input
              id="entry-email"
              name="email"
              ref={emailInput}
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={128}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={
                config.register_email_domain
                  ? "you@" + config.register_email_domain
                  : t("register.email")
              }
              required
              className={AUTH_INPUT}
              value={email}
              disabled={busy || sending}
              readOnly={step !== "email"}
              onChange={(event) => {
                const next = event.target.value.trim();
                switchAddress(next);
                onEmailChange(next);
                setInvalidEmail(false);
                resetError();
              }}
              onBlur={() => setInvalidEmail(!!email && !!invalid)}
              aria-invalid={invalidEmail && !!invalid}
              aria-describedby={invalidEmail && invalid ? "entry-email-error" : "entry-policy"}
            />
          </AuthField>
          <p id="entry-policy" className="text-muted-foreground mt-2 text-xs leading-5">
            {signingUp
              ? config.register_email_domain
                ? t("entry.restricted", { domain: config.register_email_domain })
                : config.register_email_domains?.length
                  ? t("entry.personal")
                  : t("entry.newUser")
              : t(config.register_enabled ? "entry.newUser" : "entry.existing")}
          </p>
        </div>
        {step !== "email" && (
          <div className="mq-entry-address">
            {ticket && <CheckCircle2 aria-hidden className="size-4 shrink-0" />}
            <bdi title={address} className="min-w-0 wrap-anywhere">
              {address}
            </bdi>
            <button
              type="button"
              className="mq-auth-link shrink-0"
              onClick={edit}
              disabled={busy || sending}
            >
              {t("entry.edit")}
            </button>
          </div>
        )}
        {step === "verify" && (
          <div>
            <label htmlFor="entry-code" className="text-sm font-medium">
              {t("register.code")}
            </label>
            <Input
              ref={codeInput}
              id="entry-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              name="code"
              className="mq-auth-input mq-entry-code mt-2 w-full rounded-xl text-center font-mono text-2xl tabular-nums"
              placeholder="······"
              value={code}
              disabled={busy || sending}
              aria-invalid={!!errorText}
              aria-describedby={errorText ? "entry-error" : "entry-code-hint"}
              onChange={(event) => {
                const next = event.target.value.normalize("NFKC").replace(/\D/g, "").slice(0, 6);
                setCode(next);
                resetError();
                if (next.length === 6) void finish(next);
              }}
            />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-xs">
              <span id="entry-code-hint" className="text-muted-foreground">
                {t("entry.valid")}
              </span>
              <button
                type="button"
                className="mq-auth-link mq-auth-send tabular-nums"
                onClick={request}
                disabled={busy || sending || remaining > 0}
                aria-busy={sending}
              >
                {remaining > 0
                  ? t("code.resendIn", { seconds: remaining })
                  : t(sending ? "code.sending" : "entry.resend")}
              </button>
            </div>
          </div>
        )}
        {step === "create" && (
          <AuthField id="entry-secret" icon={LockKeyhole} label={t("entry.setPassword")}>
            <PasswordField
              ref={secretInput}
              id="entry-secret"
              name="password"
              autoComplete="new-password"
              required
              maxLength={128}
              value={secret}
              className={AUTH_INPUT}
              placeholder={t("register.passwordPlaceholder")}
              aria-invalid={!!errorText}
              aria-describedby={errorText ? "entry-error" : undefined}
              onChange={(event) => {
                setSecret(event.target.value);
                resetError();
              }}
              disabled={busy}
            />
          </AuthField>
        )}
        {errorText && (
          <p id="entry-error" role="alert" className="text-destructive text-sm wrap-anywhere">
            {errorText}
          </p>
        )}
        <Button
          type="submit"
          className={AUTH_SUBMIT}
          size="lg"
          disabled={busy || sending || (step === "verify" && code.length !== 6)}
        >
          {busy || sending ? (
            <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
          ) : null}
          {sending ? t("code.sending") : busy ? t("entry.working") : action}
          {!busy && !sending && <ArrowRight aria-hidden />}
        </Button>
      </form>
      {step === "email" && config.google_client_id && (
        <GoogleSignIn
          clientId={config.google_client_id}
          busy={busy || sending}
          onSubmit={onSubmit}
        />
      )}
      {step !== "create" && (
        <button
          type="button"
          className="mq-auth-method mt-3 flex w-full items-center justify-center gap-2 rounded-full border text-sm font-medium"
          onClick={onPassword}
          disabled={busy || sending}
        >
          <LockKeyhole aria-hidden className="size-4" />
          {t("login.usePassword")}
        </button>
      )}
    </>
  );
}
