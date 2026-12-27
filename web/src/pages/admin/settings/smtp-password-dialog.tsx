import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { replaceSmtpPassword } from "@/api/admin/settings";
import { DialogSession } from "@/components/dialog-session";
import { Notice } from "@/components/admin-ui/notice";
import sleep from "@/assets/auth/sleep.webp";
import { FormField } from "@/components/admin-ui/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/admin-ui/dialog";
import { Input } from "@/components/ui/input";

import { useAliveRef } from "../use-admin";

/**
 * 替换 SMTP 密码（仅 super_admin）。密码永远只写：
 * - 输入框从空白开始，type=password、autocomplete=new-password；
 * - 明文只存在于对话框 state 里，提交时取走并立刻清空，不进 URL、store、日志。
 * @param open 是否打开
 * @param onClose 关闭
 * @param onReplaced 替换成功后回调（让页面刷新 has_password）
 */
export function SmtpPasswordDialog({
  open,
  hasPassword,
  onClose,
  onReplaced,
}: {
  open: boolean;
  hasPassword: boolean;
  onClose: () => void;
  onReplaced: () => void;
}) {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const close = () => {
    if (!lock.current) onClose();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent className="sm:max-w-md motion-reduce:animate-none" showCloseButton={!pending}>
        <DialogSession open={open}>
          <PasswordBody
            hasPassword={hasPassword}
            onClose={close}
            onReplaced={onReplaced}
            pending={pending}
            begin={() => {
              if (lock.current || !open) return false;
              lock.current = true;
              setPending(true);
              return true;
            }}
            end={() => {
              lock.current = false;
              setPending(false);
            }}
          />
        </DialogSession>
      </DialogContent>
    </Dialog>
  );
}
function PasswordBody({
  hasPassword,
  onClose,
  onReplaced,
  pending: busy,
  begin,
  end,
}: {
  hasPassword: boolean;
  onClose: () => void;
  onReplaced: () => void;
  pending: boolean;
  begin: () => boolean;
  end: () => void;
}) {
  const { t } = useTranslation("admin");
  const aliveRef = useAliveRef();
  const [password, setPassword] = useState("");
  const [failed, setFailed] = useState(false);
  const tooLong = new TextEncoder().encode(password.trim()).length > 1024;
  const ready = !!password.trim() && !tooLong;

  const submit = async () => {
    if (!ready || busy || !begin()) return;
    const body = { password };
    setPassword("");
    setFailed(false);
    try {
      await replaceSmtpPassword(body);
    } catch {
      if (aliveRef.current) setFailed(true);
      return;
    } finally {
      end();
    }
    if (!aliveRef.current) return;
    toast.success(t(hasPassword ? "email.passwordReplaced" : "email.passwordSaved"));
    onReplaced();
    onClose();
  };

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <div className="flex min-w-0 items-center gap-3 pr-5">
          <img
            src={sleep}
            alt=""
            width="64"
            height="64"
            className="size-16 shrink-0 object-contain motion-safe:animate-in motion-safe:fade-in"
          />
          <div className="min-w-0 text-left">
            <DialogTitle>
              {t(hasPassword ? "email.replacePassword" : "email.setPassword")}
            </DialogTitle>
            <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
              {t("email.newPasswordHint")}
            </p>
          </div>
        </div>
      </DialogHeader>
      <FormField
        label={t("email.smtpPassword")}
        htmlFor="smtp-new-password"
        error={tooLong ? t("email.passwordMax") : undefined}
        required
      >
        <Input
          id="smtp-new-password"
          type="password"
          className="h-10 rounded-xl font-mono max-sm:text-base"
          aria-invalid={tooLong}
          autoComplete="new-password"
          spellCheck={false}
          autoFocus
          value={password}
          disabled={busy}
          onChange={(event) => {
            setPassword(event.target.value);
            setFailed(false);
          }}
        />
      </FormField>
      {failed && <Notice tone="danger">{t("email.passwordFailed")}</Notice>}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          {t("shell.cancel")}
        </Button>
        <Button type="submit" disabled={!ready || busy}>
          {busy && <Loader2 className="motion-safe:animate-spin" />}
          {t(busy ? "email.saving" : hasPassword ? "email.replace" : "email.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
