import { useTranslation } from "react-i18next";
import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  CircleAlert,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  ShieldQuestion,
} from "lucide-react";
import { create } from "zustand";
import look from "@/assets/auth/look.webp";
import sleep from "@/assets/auth/sleep.webp";
import jump from "@/assets/auth/jump.webp";
import think from "@/assets/auth/think.webp";
import clouds from "@/assets/miiqo-sky.webp";
import { passwordBytes, PASSWORD_MIN_BYTES, PASSWORD_MAX_BYTES } from "@/utils/auth/register-rules";
import { toast } from "sonner";

import { changePassword } from "@/api/me";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { PasswordField } from "@/pages/login/password-field";
import { useMeStore } from "@/store/me";
import {
  canSubmitPassword,
  formatLockCountdown,
  PASSWORD_LOCK_MS,
  LOGIN_MIN_CHARACTERS,
  passwordHints,
  submitPasswordChange,
  type FieldHint,
  type PasswordValues,
} from "@/utils/profile/password-form";
import { getToken, setToken } from "@/utils/storage/token";

const EMPTY: PasswordValues = { old: "", next: "", confirm: "" };

/** 切换标签后恢复当前账号的提交状态和锁定截止时间。敏感字段只留在表单组件里。 */
const usePasswordRequests = create<Record<string, "saving" | number | undefined>>(() => ({}));
const poses = { idle: look, sleep, success: jump, locked: think };

/** 提示颜色 */
const HINT_CLASS: Record<FieldHint["tone"], string> = {
  muted: "text-muted-foreground",
  ok: "text-status-success",
  error: "text-destructive",
};

/**
 * 一个密码字段：标签 + 带显示开关的输入框 + 下方提示（后端错误优先）
 */
function Field({
  id,
  label,
  autoComplete,
  placeholder,
  value,
  disabled,
  hint,
  onChange,
  onVisibilityChange,
}: {
  id: string;
  label: string;
  autoComplete: string;
  placeholder: string;
  value: string;
  disabled: boolean;
  hint: FieldHint | null;
  onChange: (value: string) => void;
  onVisibilityChange: (shown: boolean) => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <PasswordField
        id={id}
        name={id}
        required
        onVisibilityChange={onVisibilityChange}
        autoComplete={autoComplete}
        placeholder={placeholder}
        maxLength={128}
        value={value}
        disabled={disabled}
        aria-invalid={hint?.tone === "error"}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      <p
        id={`${id}-hint`}
        aria-live="polite"
        className={cn("min-h-4 text-xs tabular-nums", hint && HINT_CLASS[hint.tone])}
      >
        {hint?.text}
      </p>
    </div>
  );
}

/**
 * 安全 tab：修改密码（设计 §6.7）。三个字段都带显示密码开关、允许粘贴、autocomplete 正确；
 * 前端即时提示只做参考，以后端为准。成功后用新令牌 setToken、toast、清空表单；
 * 55001 落在当前密码下（带剩余次数），55003/55002 落在新密码下，55004 在顶部提示并禁用按钮倒计时。
 */
export function SecurityTab() {
  const me = useMeStore((state) => state.me);
  return me ? <PasswordForm key={me.id} userId={me.id} username={me.username} /> : null;
}

function PasswordForm({ userId, username }: { userId: string; username: string }) {
  const { t } = useTranslation("profile");
  const request = usePasswordRequests((state) => state[userId]);
  const saving = request === "saving";
  const lockedUntil = typeof request === "number" ? request : 0;
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(0);
  const [success, setSuccess] = useState(false);
  const [session, setSession] = useState(0);
  const onVisibilityChange = (shown: boolean) => setRevealed((count) => count + (shown ? 1 : -1));
  const [values, setValues] = useState<PasswordValues>(EMPTY);
  const [errors, setErrors] = useState<{ old?: string; next?: string }>({});
  const [banner, setBanner] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const locked = lockedUntil > now;

  /** 锁定期间每秒刷新倒计时，到点自动解锁 */
  useEffect(() => {
    if (!locked) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [locked]);

  const hints = passwordHints(values, username);
  const canSubmit = canSubmitPassword(values, username, { locked, saving });

  const set = (key: keyof PasswordValues, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (key !== "confirm") setErrors((prev) => ({ ...prev, [key]: undefined }));
    if (!locked) setBanner("");
    setSuccess(false);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || usePasswordRequests.getState()[userId] === "saving") return;
    const token = getToken();
    const current = () =>
      !!token && useMeStore.getState().me?.id === userId && getToken() === token;
    usePasswordRequests.setState({ [userId]: "saving" });
    setErrors({});
    setBanner("");
    let renewed = false;
    const result = await submitPasswordChange(values, {
      changePassword,
      setToken: (next, until, role) => {
        if (!current()) return;
        setToken(next, until, role);
        renewed = true;
      },
    });
    const lock = !result.ok && result.hint?.lock;
    const time = Date.now();
    usePasswordRequests.setState({ [userId]: lock ? time + PASSWORD_LOCK_MS : undefined });
    if (result.ok) {
      if (!renewed) return;
      setSession((n) => n + 1);
      setFocused(false);
      setRevealed(0);
      setValues(EMPTY);
      setSuccess(true);
      toast.success(t("passwordChanged"));
      return;
    }
    if (!current()) return;
    const hint = result.hint;
    if (!hint) return;
    if (hint.field === "form") {
      if (lock) setNow(time);
      else setBanner(hint.message);
    } else {
      setErrors({ [hint.field]: hint.message });
    }
  };

  const errorHint = (text?: string): FieldHint | null => (text ? { tone: "error", text } : null);
  const shownBanner = banner || (locked ? t("passwordLocked") : "");

  const pose = focused || revealed > 0 ? "sleep" : locked ? "locked" : success ? "success" : "idle";
  const bytes = passwordBytes(values.next);
  const checks = [
    {
      label: t("passwordRuleLength"),
      met:
        bytes >= PASSWORD_MIN_BYTES &&
        bytes <= PASSWORD_MAX_BYTES &&
        Array.from(values.next).length >= LOGIN_MIN_CHARACTERS,
    },
    {
      label: t("passwordRuleUnique"),
      met:
        !!values.old &&
        !!values.next &&
        values.old !== values.next &&
        values.next.toLowerCase() !== username.trim().toLowerCase(),
    },
    { label: t("passwordRuleMatch"), met: hints.confirm?.tone === "ok" },
  ];
  return (
    <div className="profile-settings profile-security items-start">
      <form
        key={session}
        onFocusCapture={(event) => {
          if (event.target instanceof HTMLInputElement) setFocused(true);
        }}
        onBlurCapture={(event) => {
          if (event.target instanceof HTMLInputElement) setFocused(false);
        }}
        className="profile-surface grid min-w-0 grid-cols-1 gap-3"
        aria-busy={saving}
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <div className="security-heading">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <ShieldCheck className="size-5" />
            {t("changePassword")}
          </h2>
          <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
            {t("changePasswordHint")}
          </p>
        </div>
        {shownBanner && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{shownBanner}</AlertDescription>
          </Alert>
        )}
        {/* 给密码管理器认出是哪个账号 */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={username}
          readOnly
          hidden
        />
        <Field
          id="pw-old"
          label={t("currentPassword")}
          autoComplete="current-password"
          placeholder={t("enterCurrent")}
          value={values.old}
          disabled={saving || locked}
          onVisibilityChange={onVisibilityChange}
          hint={errorHint(errors.old)}
          onChange={(value) => set("old", value)}
        />
        <Field
          id="pw-new"
          label={t("newPassword")}
          autoComplete="new-password"
          placeholder={t("atLeastEight")}
          value={values.next}
          disabled={saving || locked}
          onVisibilityChange={onVisibilityChange}
          hint={errorHint(errors.next) ?? hints.next}
          onChange={(value) => set("next", value)}
        />
        <Field
          id="pw-confirm"
          label={t("confirmPassword")}
          autoComplete="new-password"
          placeholder={t("reenter")}
          value={values.confirm}
          disabled={saving || locked}
          onVisibilityChange={onVisibilityChange}
          hint={hints.confirm}
          onChange={(value) => set("confirm", value)}
        />
        <Button type="submit" className="w-full tabular-nums" disabled={!canSubmit}>
          {saving ? <LoaderCircle className="motion-safe:animate-spin" /> : <LockKeyhole />}
          {saving
            ? t("submitting")
            : locked
              ? t("tryIn", { time: formatLockCountdown(lockedUntil - now) })
              : t("changePassword")}
        </Button>
      </form>
      <section className="profile-surface security-guide grid min-w-0 content-start gap-4">
        <div className="security-art" aria-hidden data-password-pose={pose}>
          <img src={clouds} className="security-clouds" draggable={false} alt="" />
          <img key={pose} src={poses[pose]} className="security-rabbit" draggable={false} alt="" />
        </div>
        <h2 className="text-base font-semibold">{t("passwordRules")}</h2>
        <ul className="grid gap-3 text-[13px] leading-relaxed">
          {checks.map(({ label, met }) => (
            <li key={label} className="security-check" data-met={met}>
              <span className="security-check-mark">
                {met && <Check aria-hidden className="size-3.5" />}
              </span>
              <span>
                {label}
                {met && <span className="sr-only"> {t("passwordRuleMet")}</span>}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground text-xs leading-relaxed">{t("passwordRuleSignup")}</p>
        <p className="security-lock-note text-muted-foreground flex items-start gap-2 text-xs leading-relaxed">
          <ShieldQuestion className="mt-0.5 size-4 shrink-0" />
          {t("passwordRuleLock")}
        </p>
      </section>
    </div>
  );
}
