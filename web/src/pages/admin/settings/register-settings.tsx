import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Loader2,
  LockKeyhole,
  Mail,
  RotateCcw,
  UserRoundPlus,
  Timer,
  Layers3,
  Terminal,
  Carrot,
} from "lucide-react";
import wave from "@/assets/auth/wave.webp";
import think from "@/assets/auth/think.webp";
import { toast } from "sonner";

import { updateRegisterSettings } from "@/api/admin/settings";
import type { RegisterSettings } from "@/api/admin/settings/type.d";
import { FormField } from "@/components/admin-ui/form-field";
import { PageHeader, PageHeaderHeading, PageHeaderTitle } from "@/components/admin-ui/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { GLASS_PANEL } from "@/components/admin-ui/glass";
import { useAdminStore } from "@/store/admin";
import { canManageInfra } from "@/utils/admin/role";
import {
  canSaveRegisterSettings,
  validateRegisterSettings,
  type RegisterSettingsValues,
  type RegisterSettingsErrors,
} from "@/utils/admin/smtp-rules";

import { ReadOnlyNotice } from "../shared";
import { useAliveRef } from "../use-admin";
import { SettingsError, SettingsSkeleton } from "./settings-state";
import { useRegisterSettings } from "./use-settings";

const toValues = (settings: RegisterSettings): RegisterSettingsValues => ({
  register_enabled: settings.register_enabled,
  miiqo_gmail_only: settings.miiqo_gmail_only,
  initial_credits: String(settings.initial_credits),
  default_max_active_tasks: String(settings.default_max_active_tasks),
  queue_multiplier: String(settings.queue_multiplier),
  queue_max_wait_minutes: String(settings.queue_max_wait_minutes),
  cli_token_days: String(settings.cli_token_days),
});

/** 参数变化时同步核对米可注册入口、排队总数和命令行授权时长。 */
function SignupPreview({
  values,
  errors,
  dirty,
}: {
  values: RegisterSettingsValues;
  errors: RegisterSettingsErrors;
  dirty: boolean;
}) {
  const { t } = useTranslation("admin");
  const open = values.register_enabled;
  const queue =
    errors.default_max_active_tasks || errors.queue_multiplier
      ? null
      : Number(values.default_max_active_tasks) * Number(values.queue_multiplier);
  const rows = [
    {
      Icon: Carrot,
      label: t("register.initialCredits"),
      value: errors.initial_credits ? null : Number(values.initial_credits).toLocaleString(),
    },
    { Icon: Layers3, label: t("register.activeCap"), value: queue },
    {
      Icon: Timer,
      label: t("register.queueTimeout"),
      value: errors.queue_max_wait_minutes ? null : values.queue_max_wait_minutes.trim(),
    },
    {
      Icon: Terminal,
      label: t("register.cliDays"),
      value: errors.cli_token_days ? null : values.cli_token_days.trim(),
    },
  ];
  return (
    <aside
      data-slot="signup-preview"
      className="bg-chrome-hover ring-chrome-border flex min-w-0 flex-col gap-4 rounded-2xl p-4 ring-1"
    >
      <div className="flex items-center gap-3">
        <img
          key={String(open)}
          src={open ? wave : think}
          alt=""
          width="66"
          height="68"
          className="size-16 shrink-0 object-contain motion-safe:animate-in motion-safe:zoom-in-90"
        />
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">
            {t(dirty ? "register.preview" : "register.current")}
          </p>
          <h2 className="mt-1 text-base font-semibold" role="status">
            {t(open ? "register.open" : "register.closed")}
          </h2>
          {open && typeof values.miiqo_gmail_only === "boolean" && (
            <p className="text-muted-foreground mt-1 text-xs wrap-anywhere">
              {t(values.miiqo_gmail_only ? "register.gmailPreview" : "register.emailPreview")}
            </p>
          )}
        </div>
      </div>
      <dl className="border-chrome-border grid gap-3 border-t pt-4">
        {rows.map(({ Icon, label, value }) => (
          <div key={label} className="flex min-w-0 items-start justify-between gap-3 text-sm">
            <dt className="text-muted-foreground flex items-start gap-2">
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {label}
            </dt>
            <dd className="max-w-1/2 text-right font-semibold tabular-nums wrap-anywhere">
              {value ?? "—"}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground text-xs leading-relaxed">{t("register.capacityHint")}</p>
    </aside>
  );
}

/**
 * 注册设置表单：开放注册开关、新用户初始积分、默认并发上限，以及排队倍数与排队超时（任务队列的用户侧限流）、命令行登录有效期。
 * @param settings 已保存的设置
 * @param canWrite 是否可写（super_admin）
 * @param onSaved 保存成功后带回服务端返回的设置
 */
function RegisterForm({
  settings,
  canWrite,
  onSaved,
}: {
  settings: RegisterSettings;
  canWrite: boolean;
  onSaved: (next: RegisterSettings) => void;
}) {
  const { t } = useTranslation("admin");
  const aliveRef = useAliveRef();
  const initial = toValues(settings);
  const [draft, setDraft] = useState<Partial<RegisterSettingsValues>>({});
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const values = { ...initial, ...draft };
  const dirty = Object.keys(draft).some(
    (key) =>
      values[key as keyof RegisterSettingsValues] !== initial[key as keyof RegisterSettingsValues],
  );

  // 后台助手刷新时同步未编辑的字段，保留管理员正在输入的内容。
  const edit = <K extends keyof RegisterSettingsValues>(
    key: K,
    value: RegisterSettingsValues[K],
  ) => {
    setFailed(false);
    setDraft((previous) => {
      const next = { ...previous };
      if (value === initial[key]) delete next[key];
      else next[key] = value;
      return next;
    });
  };
  const [saving, setSaving] = useState(false);
  const errors = validateRegisterSettings(values);
  const canSave = canSaveRegisterSettings({ values, initial, canWrite, saving });

  const save = async () => {
    if (!canSave || sending.current) return;
    sending.current = true;
    setFailed(false);
    setSaving(true);
    try {
      const next = await updateRegisterSettings({
        register_enabled: values.register_enabled,
        ...(values.miiqo_gmail_only !== initial.miiqo_gmail_only && {
          miiqo_gmail_only: values.miiqo_gmail_only,
        }),
        initial_credits: Number(values.initial_credits),
        default_max_active_tasks: Number(values.default_max_active_tasks),
        queue_multiplier: Number(values.queue_multiplier),
        queue_max_wait_minutes: Number(values.queue_max_wait_minutes),
        cli_token_days: Number(values.cli_token_days),
      });
      if (!aliveRef.current) return;
      toast.success(t("register.saved"));
      setDraft({});
      onSaved({ ...next, miiqo_gmail_only: next.miiqo_gmail_only ?? values.miiqo_gmail_only });
    } catch {
      if (aliveRef.current) setFailed(true);
    } finally {
      sending.current = false;
      if (aliveRef.current) setSaving(false);
    }
  };

  const numberField = (
    key: keyof RegisterSettingsErrors,
    id: string,
    label: string,
    hint: string,
  ) => (
    <FormField htmlFor={id} label={label} hint={hint} error={errors[key]}>
      <Input
        id={id}
        inputMode="numeric"
        value={values[key]}
        disabled={!canWrite || saving}
        aria-invalid={!!errors[key]}
        className="h-10 rounded-xl tabular-nums max-sm:text-base"
        onChange={(event) => edit(key, event.target.value)}
      />
    </FormField>
  );
  return (
    <form
      aria-busy={saving}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Card className={GLASS_PANEL}>
        <CardContent className="@container">
          <div className="grid min-w-0 items-start gap-6 @min-[740px]:grid-cols-[minmax(0,1fr)_minmax(280px,34%)]">
            <div className="grid min-w-0 gap-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    id="register-enabled-label"
                    htmlFor="register-enabled"
                    className="flex items-center gap-2 text-sm font-medium"
                  >
                    {values.register_enabled ? (
                      <UserRoundPlus className="size-4 shrink-0" />
                    ) : (
                      <LockKeyhole className="size-4 shrink-0" />
                    )}
                    {t("register.enabled")}
                  </label>
                </div>
                <Switch
                  id="register-enabled"
                  aria-labelledby="register-enabled-label"
                  checked={values.register_enabled}
                  disabled={!canWrite || saving}
                  onCheckedChange={(checked) => edit("register_enabled", checked)}
                />
              </div>
              {typeof values.miiqo_gmail_only === "boolean" && (
                <div className="flex items-center justify-between gap-4">
                  <label
                    id="miiqo-gmail-label"
                    htmlFor="miiqo-gmail-only"
                    className="flex items-center gap-2 text-sm font-medium"
                  >
                    <Mail className="size-4 shrink-0" />
                    {t("register.miiqoGmailOnly")}
                  </label>
                  <Switch
                    id="miiqo-gmail-only"
                    aria-labelledby="miiqo-gmail-label"
                    checked={values.miiqo_gmail_only}
                    disabled={!canWrite || saving}
                    onCheckedChange={(checked) => edit("miiqo_gmail_only", checked)}
                  />
                </div>
              )}
              <div className="border-chrome-border grid min-w-0 items-start gap-4 border-t pt-5 @min-[480px]:grid-cols-2">
                {numberField(
                  "initial_credits",
                  "register-credits",
                  t("register.initialCredits"),
                  t("register.minimum"),
                )}
                {numberField(
                  "default_max_active_tasks",
                  "register-limit",
                  t("register.concurrentLimit"),
                  "1–64",
                )}
                {numberField(
                  "queue_multiplier",
                  "register-queue-multiplier",
                  t("register.queueMultiplier"),
                  "1–20",
                )}
                {numberField(
                  "queue_max_wait_minutes",
                  "register-queue-max-wait",
                  t("register.queueTimeout"),
                  "5–1440",
                )}
                {numberField(
                  "cli_token_days",
                  "register-cli-token-days",
                  t("register.cliDays"),
                  "1–365",
                )}
              </div>
            </div>
            <SignupPreview values={values} errors={errors} dirty={dirty} />
          </div>
        </CardContent>
        {canWrite && (
          <CardFooter className="flex flex-wrap items-center justify-end gap-2">
            {failed && (
              <p role="alert" className="text-destructive mr-auto text-sm">
                {t("register.saveFailed")}
              </p>
            )}
            {dirty && (
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setDraft({});
                  setFailed(false);
                }}
              >
                <RotateCcw />
                {t("register.reset")}
              </Button>
            )}
            <Button type="submit" disabled={!canSave}>
              {saving && <Loader2 className="motion-safe:animate-spin" />}
              {t(saving ? "register.saving" : "register.save")}
            </Button>
          </CardFooter>
        )}
      </Card>
    </form>
  );
}

/**
 * 注册设置页（/admin/settings/register）：super_admin 可改，admin 只读。
 * 请求错误的全局提示由拦截器弹，这里不重复。
 */
export default function RegisterSettingsPage() {
  const { t } = useTranslation("admin");
  const role = useAdminStore((state) => state.role);
  const canWrite = canManageInfra(role);
  const { data, status, reload, setData } = useRegisterSettings();

  return (
    <div className="h-full overflow-y-auto">
      <main className="max-w-6xl px-4 py-6 lg:px-6">
        <PageHeader>
          <PageHeaderHeading>
            <PageHeaderTitle>{t("nav.register")}</PageHeaderTitle>
          </PageHeaderHeading>
        </PageHeader>

        {!canWrite && <ReadOnlyNotice className="mb-4" what={t("register.editSettings")} />}

        {status === "loading" && <SettingsSkeleton />}
        {status === "error" && <SettingsError onRetry={() => void reload()} />}
        {status === "ready" && data && (
          <RegisterForm
            key={String(canWrite)}
            settings={data}
            canWrite={canWrite}
            onSaved={setData}
          />
        )}
      </main>
    </div>
  );
}
