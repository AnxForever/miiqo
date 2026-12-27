import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyRound, Loader2, Mail, RotateCcw, Send, Server } from "lucide-react";
import { toast } from "sonner";

import fail from "@/assets/auth/fail.webp";
import thinking from "@/assets/auth/think.webp";
import jump from "@/assets/auth/jump.webp";
import wave from "@/assets/auth/wave.webp";
import { WritingLight } from "@/components/miiqo/writing-light";
import { cn } from "@/lib/utils";
import { validateEmail } from "@/utils/auth/register-rules";
import { sendSmtpTest, updateSmtpSettings } from "@/api/admin/settings";
import type { SmtpSettings } from "@/api/admin/settings/type.d";
import { FormField } from "@/components/admin-ui/form-field";
import { OptionSelect } from "@/components/admin-ui/option-select";
import { Notice } from "@/components/admin-ui/notice";
import { PageHeader, PageHeaderHeading, PageHeaderTitle } from "@/components/admin-ui/page-header";
import { StatusLabel } from "@/components/admin-ui/status-dot";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { GLASS_PANEL } from "@/components/admin-ui/glass";
import { useAdminStore } from "@/store/admin";
import { canManageInfra } from "@/utils/admin/role";
import {
  SMTP_DEFAULT_PORT,
  canSaveSmtp,
  canSendTest,
  smtpChanged,
  validateSmtpForm,
  type SmtpEncryption,
  type SmtpFormValues,
} from "@/utils/admin/smtp-rules";
import { ApiError } from "@/utils/requests/request";
import { formatDate } from "@/i18n/format";
import { useLocale } from "@/i18n/use-locale";

import { ReadOnlyNotice } from "../shared";
import { useAliveRef } from "../use-admin";
import { SettingsError, SettingsSkeleton } from "./settings-state";
import { SmtpPasswordDialog } from "./smtp-password-dialog";
import { useSmtpSettings } from "./use-settings";

const toValues = (settings: SmtpSettings): SmtpFormValues => ({
  host: settings.host,
  port: settings.port ? String(settings.port) : "",
  encryption: settings.encryption || "starttls",
  username: settings.username,
  from_address: settings.from_address,
  from_name: settings.from_name,
  enabled: settings.enabled,
});

/** 最近一次测试状态 */
function CheckStatus({ settings }: { settings: SmtpSettings }) {
  const { t } = useTranslation("admin");
  const { locale } = useLocale();
  if (settings.last_check_ok === null) {
    return <StatusLabel tone="neutral">{t("email.notTested")}</StatusLabel>;
  }
  const checkedAt = settings.last_check_at ? Date.parse(settings.last_check_at) : NaN;
  return (
    <div className="flex flex-col gap-1">
      <StatusLabel tone={settings.last_check_ok ? "success" : "danger"}>
        {t(settings.last_check_ok ? "email.testPassed" : "email.testFailed")}
        {Number.isFinite(checkedAt) && " · " + formatDate(checkedAt, locale)}
      </StatusLabel>
      {!settings.last_check_ok && settings.last_check_error && (
        <p className="text-muted-foreground text-xs wrap-anywhere">{settings.last_check_error}</p>
      )}
    </div>
  );
}

/** 只用已保存的配置测试，收件人和回执属于本次操作。 */
function TestCard({
  settings,
  values,
  dirty,
  canWrite,
  saving,
  onDone,
}: {
  settings: SmtpSettings;
  values: SmtpFormValues;
  dirty: boolean;
  canWrite: boolean;
  saving: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation("admin");
  const aliveRef = useAliveRef();
  const sending = useRef(false);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    | { ok: true; email: string }
    | { ok: false; message: string; previousCheck: SmtpSettings["last_check_at"] }
    | null
  >(null);
  const complete = !!(settings.host && settings.port && settings.from_address);
  const configured = complete && (!settings.username || settings.has_password);
  const canSend = canSendTest({ dirty, configured, to, canWrite, busy: busy || saving });
  const hint = dirty
    ? "email.saveFirst"
    : !complete
      ? "email.incomplete"
      : !configured
        ? "email.needPassword"
        : null;
  const error = to.trim() ? validateEmail(to) : null;
  const send = async () => {
    if (!canSend || sending.current) return;
    const email = to.trim();
    sending.current = true;
    setBusy(true);
    setResult(null);
    try {
      await sendSmtpTest({ to: email });
      if (aliveRef.current) setResult({ ok: true, email });
    } catch (cause) {
      if (aliveRef.current)
        setResult({
          ok: false,
          message: cause instanceof ApiError ? cause.message : "",
          previousCheck: settings.last_check_at,
        });
    } finally {
      sending.current = false;
      if (aliveRef.current) {
        setBusy(false);
        onDone();
      }
    }
  };
  const latestError =
    result?.ok === false &&
    settings.last_check_ok === false &&
    result.previousCheck !== settings.last_check_at
      ? settings.last_check_error
      : "";
  const pose = busy ? thinking : result?.ok ? jump : result ? fail : wave;
  return (
    <Card className={cn(GLASS_PANEL, "gap-4 overflow-hidden pt-0")}>
      <div
        data-slot="sender-preview"
        className="border-chrome-border relative flex min-w-0 items-center gap-3 border-b bg-linear-to-br from-orange-300/20 via-rose-200/10 to-sky-300/10 px-5 py-5"
      >
        <img
          key={pose}
          src={pose}
          alt=""
          width={74}
          height={78}
          className="h-20 w-17 shrink-0 object-contain motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95"
        />
        <div className="min-w-0">
          <p className="text-muted-foreground mb-1 inline-flex items-center gap-1.5 text-xs">
            <Mail aria-hidden className="size-3.5" />
            {t("email.senderPreview")}
          </p>
          {values.from_name.trim() && (
            <p className="font-semibold wrap-anywhere">{values.from_name.trim()}</p>
          )}
          <p className="text-muted-foreground text-xs leading-relaxed wrap-anywhere">
            {values.from_address.trim() || t("email.addressPending")}
          </p>
        </div>
      </div>
      <CardContent className="grid min-w-0 gap-3">
        <CardTitle className="text-sm">{t("email.testTitle")}</CardTitle>
        {canWrite && (
          <form
            className="grid min-w-0 gap-3"
            noValidate
            aria-busy={busy}
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <FormField htmlFor="smtp-to" label={t("email.recipient")} error={error ?? undefined}>
              <div className="relative">
                <Input
                  id="smtp-to"
                  aria-label={t("email.recipient")}
                  type="email"
                  placeholder="director@example.com"
                  autoComplete="off"
                  value={to}
                  aria-invalid={!!error}
                  className="h-10 rounded-xl max-sm:text-base"
                  disabled={busy}
                  onChange={(event) => {
                    setTo(event.target.value);
                    setResult(null);
                  }}
                />
                <WritingLight />
              </div>
            </FormField>
            {hint && <p className="text-muted-foreground text-xs">{t(hint)}</p>}
            <Button type="submit" variant="outline" className="h-10 rounded-xl" disabled={!canSend}>
              {busy ? <Loader2 className="motion-safe:animate-spin" /> : <Send />}
              {t(busy ? "email.sending" : "email.send")}
            </Button>
          </form>
        )}
        {result ? (
          <Notice className="wrap-anywhere" tone={result.ok ? "success" : "danger"}>
            {result.ok
              ? t("email.savedTo", { email: result.email })
              : latestError || result.message || t("email.testError")}
          </Notice>
        ) : (
          <CheckStatus settings={settings} />
        )}
      </CardContent>
    </Card>
  );
}

/** SMTP 表单与测试卡片 */
function SmtpForm({
  settings,
  canWrite,
  onSaved,
  reload,
}: {
  settings: SmtpSettings;
  canWrite: boolean;
  onSaved: (next: SmtpSettings) => void;
  reload: () => Promise<void>;
}) {
  const { t } = useTranslation("admin");
  const aliveRef = useAliveRef();
  const initial = toValues(settings);
  const [draft, setDraft] = useState<Partial<SmtpFormValues>>({});
  const values = { ...initial, ...draft };
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const lock = useRef(false);
  const errors = validateSmtpForm(values);
  const dirty = smtpChanged(values, initial);
  const canSave = canSaveSmtp({ values, initial, canWrite, saving });
  const disabled = !canWrite || saving;
  const patch = (changes: Partial<SmtpFormValues>) => {
    setFailed(false);
    setDraft((previous) => {
      const next = { ...previous, ...changes };
      for (const key of Object.keys(next) as (keyof SmtpFormValues)[]) {
        if (next[key] === initial[key]) delete next[key];
      }
      return next;
    });
  };
  const save = async () => {
    if (!canSave || lock.current) return;
    lock.current = true;
    setFailed(false);
    setSaving(true);
    try {
      const next = await updateSmtpSettings({
        host: values.host.trim(),
        port: Number(values.port),
        encryption: values.encryption,
        username: values.username.trim(),
        from_address: values.from_address.trim(),
        from_name: values.from_name.trim(),
        enabled: values.enabled,
      });
      if (!aliveRef.current) return;
      setDraft({});
      onSaved(next);
      toast.success(t("email.saved"));
    } catch {
      if (aliveRef.current) setFailed(true);
    } finally {
      lock.current = false;
      if (aliveRef.current) setSaving(false);
    }
  };
  const fieldClass = "h-10 rounded-xl max-sm:text-base";
  return (
    <div className="@container/mail">
      <div className="grid min-w-0 items-start gap-5 @min-[880px]/mail:grid-cols-[minmax(0,1fr)_minmax(300px,32%)]">
        <form
          aria-busy={saving}
          className="min-w-0"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Card className={cn(GLASS_PANEL, "@container/form gap-5")}>
            <CardContent className="grid min-w-0 gap-5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <label
                  id="smtp-enabled-label"
                  htmlFor="smtp-enabled"
                  className="flex flex-1 items-center gap-2 text-sm font-semibold"
                >
                  <Mail aria-hidden className="size-4 shrink-0" />
                  {t("email.enabled")}
                </label>
                <StatusLabel tone={values.enabled ? "success" : "neutral"}>
                  {t(values.enabled ? "email.active" : "email.inactive")}
                </StatusLabel>
                <Switch
                  id="smtp-enabled"
                  aria-labelledby="smtp-enabled-label"
                  checked={values.enabled}
                  disabled={disabled}
                  onCheckedChange={(enabled) => patch({ enabled })}
                />
              </div>
              <section className="border-chrome-border grid min-w-0 gap-3 border-t pt-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <Server aria-hidden className="text-muted-foreground size-4" />
                  {t("email.connection")}
                </h2>
                <div className="grid min-w-0 grid-cols-[minmax(80px,1fr)_minmax(0,1.6fr)] gap-3 @min-[570px]/form:grid-cols-[minmax(0,1fr)_86px_160px]">
                  <FormField
                    className="col-span-2 @min-[570px]/form:col-span-1"
                    label={t("email.server")}
                    htmlFor="smtp-host"
                    required={values.enabled}
                    error={errors.host}
                  >
                    <Input
                      className={fieldClass}
                      id="smtp-host"
                      placeholder="smtp.example.com"
                      autoComplete="off"
                      maxLength={255}
                      value={values.host}
                      disabled={disabled}
                      aria-invalid={!!errors.host}
                      onChange={(event) => patch({ host: event.target.value })}
                    />
                  </FormField>
                  <FormField
                    label={t("email.port")}
                    htmlFor="smtp-port"
                    required={values.enabled}
                    error={errors.port}
                  >
                    <Input
                      id="smtp-port"
                      className={fieldClass}
                      inputMode="numeric"
                      value={values.port}
                      placeholder={SMTP_DEFAULT_PORT[values.encryption]}
                      disabled={disabled}
                      aria-invalid={!!errors.port}
                      onChange={(event) => patch({ port: event.target.value })}
                    />
                  </FormField>
                  <FormField label={t("email.encryption")} htmlFor="smtp-encryption">
                    <OptionSelect
                      id="smtp-encryption"
                      className="h-10 w-full rounded-xl"
                      value={values.encryption}
                      disabled={disabled}
                      options={(Object.keys(SMTP_DEFAULT_PORT) as SmtpEncryption[]).map((key) => ({
                        value: key,
                        label: t(`email.encryption${key[0].toUpperCase()}${key.slice(1)}`),
                      }))}
                      onValueChange={(value) => {
                        const encryption = value as SmtpEncryption;
                        const follow =
                          !values.port.trim() ||
                          values.port === SMTP_DEFAULT_PORT[values.encryption];
                        patch({
                          encryption,
                          ...(follow ? { port: SMTP_DEFAULT_PORT[encryption] } : {}),
                        });
                      }}
                    />
                  </FormField>
                </div>
                <div className="grid min-w-0 gap-3 @min-[520px]/form:grid-cols-2">
                  <FormField label={t("email.username")} htmlFor="smtp-username">
                    <Input
                      id="smtp-username"
                      autoComplete="off"
                      maxLength={255}
                      className={fieldClass}
                      value={values.username}
                      disabled={disabled}
                      placeholder={t("email.optionalLogin")}
                      onChange={(event) => patch({ username: event.target.value })}
                    />
                  </FormField>
                  <FormField label={t("email.password")} htmlFor="smtp-password-state">
                    <div className="bg-chrome-hover flex min-h-10 items-center justify-between gap-1 rounded-xl pr-1 pl-3">
                      <output
                        id="smtp-password-state"
                        className="text-muted-foreground min-w-0 text-xs"
                      >
                        {t(settings.has_password ? "email.passwordSet" : "email.passwordUnset")}
                      </output>
                      {canWrite && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="rounded-lg"
                          disabled={disabled}
                          onClick={() => setPasswordOpen(true)}
                        >
                          <KeyRound />
                          {t(settings.has_password ? "email.replacePassword" : "email.setPassword")}
                        </Button>
                      )}
                    </div>
                  </FormField>
                </div>
              </section>
              <section className="border-chrome-border grid min-w-0 gap-3 border-t pt-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <Send aria-hidden className="text-muted-foreground size-4" />
                  {t("email.sender")}
                </h2>
                <div className="grid gap-3 @min-[460px]/form:grid-cols-2">
                  <FormField
                    label={t("email.fromAddress")}
                    htmlFor="smtp-from-address"
                    required={values.enabled}
                    error={errors.from_address}
                  >
                    <Input
                      id="smtp-from-address"
                      type="email"
                      className={fieldClass}
                      placeholder="noreply@example.com"
                      maxLength={255}
                      value={values.from_address}
                      disabled={disabled}
                      aria-invalid={!!errors.from_address}
                      onChange={(event) => patch({ from_address: event.target.value })}
                    />
                  </FormField>
                  <FormField label={t("email.fromName")} htmlFor="smtp-from-name">
                    <div className="relative">
                      <Input
                        id="smtp-from-name"
                        className={fieldClass}
                        placeholder="Miiqo"
                        maxLength={128}
                        value={values.from_name}
                        disabled={disabled}
                        onChange={(event) => patch({ from_name: event.target.value })}
                      />
                      <WritingLight />
                    </div>
                  </FormField>
                </div>
              </section>
              {failed && <Notice tone="danger">{t("email.saveFailed")}</Notice>}
            </CardContent>
            {canWrite && (
              <CardFooter className="flex flex-wrap justify-end gap-2">
                {dirty && (
                  <span role="status" className="text-muted-foreground mr-auto text-xs">
                    {t("email.dirty")}
                  </span>
                )}
                {Object.keys(draft).length > 0 && (
                  <Button
                    variant="ghost"
                    type="button"
                    disabled={saving}
                    className="rounded-full"
                    onClick={() => {
                      setDraft({});
                      setFailed(false);
                    }}
                  >
                    <RotateCcw />
                    {t("email.reset")}
                  </Button>
                )}
                <Button type="submit" disabled={!canSave} className="rounded-full px-5">
                  {saving && <Loader2 className="motion-safe:animate-spin" />}
                  {t(saving ? "email.saving" : "email.save")}
                </Button>
              </CardFooter>
            )}
          </Card>
        </form>
        <TestCard
          settings={settings}
          values={values}
          canWrite={canWrite}
          saving={saving}
          dirty={dirty}
          onDone={() => void reload()}
        />
        {canWrite && (
          <SmtpPasswordDialog
            open={passwordOpen}
            hasPassword={settings.has_password}
            onClose={() => setPasswordOpen(false)}
            onReplaced={() => void reload()}
          />
        )}
      </div>
    </div>
  );
}

/**
 * 邮件服务页（/admin/settings/email）：SMTP 配置、密码替换、发送测试邮件；super_admin 可改，admin 只读。
 * 测试邮件只在收件人下方显示本次回执；编辑地址后显示服务端最近的检查结果。
 */
export default function EmailSettingsPage() {
  const { t } = useTranslation("admin");
  const role = useAdminStore((state) => state.role);
  const canWrite = canManageInfra(role);
  const { data, status, reload, setData } = useSmtpSettings();

  return (
    <div className="h-full overflow-y-auto">
      <main className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6">
        <PageHeader>
          <PageHeaderHeading>
            <PageHeaderTitle>{t("nav.email")}</PageHeaderTitle>
          </PageHeaderHeading>
        </PageHeader>

        {!canWrite && <ReadOnlyNotice className="mb-4" what={t("email.readOnly")} />}

        {status === "loading" && <SettingsSkeleton />}
        {status === "error" && <SettingsError onRetry={() => void reload()} />}
        {status === "ready" && data && (
          <SmtpForm
            key={role}
            settings={data}
            canWrite={canWrite}
            onSaved={setData}
            reload={reload}
          />
        )}
      </main>
    </div>
  );
}
