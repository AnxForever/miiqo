import { useTranslation } from "react-i18next";
import { formatDate } from "@/i18n/format";
import { getCurrentLocale } from "@/i18n/current";
import { WritingLight } from "@/components/miiqo/writing-light";
import { Loader2 } from "lucide-react";

import type { CLIDeviceInfo } from "@/api/auth/cli-device";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canApprove } from "@/utils/cli/authorize";

/** 把后端的 RFC3339 时间展示成本地时间；不依赖「现在」，避免渲染期读时钟。 */
export function formatTime(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return formatDate(at, getCurrentLocale(), { dateStyle: "medium", timeStyle: "medium" });
}

/**
 * 授权确认卡片：摆出这次授权的来龙去脉，用户亲手输入终端里的用户码后才能同意。
 * 页面刻意不显示用户码本身——带 code 的链接可以被别人转发给你，
 * 只有发起命令的那个人才在终端里看得到码，输不对就说明不是你自己发起的。
 * @param device 申请信息
 * @param account 当前登录账号：授权后命令行就是这个身份
 * @param typed 用户输入的码
 */
export function AuthorizeConfirm({
  device,
  account,
  typed,
  submitting,
  onTypedChange,
  onApprove,
  onDeny,
}: {
  device: CLIDeviceInfo;
  account: string;
  typed: string;
  submitting: boolean;
  onTypedChange: (value: string) => void;
  onApprove: () => void;
  onDeny: () => void;
}) {
  const { t } = useTranslation("auth");
  const allowed = canApprove(typed, device.user_code);

  return (
    <>
      <dl className="bg-muted/50 grid gap-2 rounded-xl p-4 text-sm">
        <Row label={t("device.account")} value={account || t("device.unknown")} />
        <Row label={t("device.requested")} value={formatTime(device.created_at)} />
        <Row label={t("device.ip")} value={device.client_ip || t("device.unknown")} />
        <Row label={t("device.device")} value={device.client_name || t("device.tool")} />
        <Row label={t("device.expires")} value={formatTime(device.expires_at)} />
      </dl>
      <p className="text-muted-foreground text-sm leading-relaxed">{t("device.instructions")}</p>
      <div className="relative flex flex-col gap-2">
        <WritingLight />
        <label className="text-sm" htmlFor="cli-confirm-code">
          {t("device.enter")}
        </label>
        <Input
          id="cli-confirm-code"
          className="h-12 rounded-xl font-mono text-base tracking-widest"
          autoCapitalize="characters"
          value={typed}
          onChange={(event) => onTypedChange(event.target.value)}
          placeholder="XXXX-XXXX"
          autoComplete="off"
          spellCheck={false}
          disabled={submitting}
        />
      </div>
      <div className="flex gap-3">
        <Button
          className="h-11 flex-1 rounded-full"
          disabled={submitting || !allowed}
          onClick={onApprove}
        >
          {submitting ? <Loader2 className="size-4 motion-safe:animate-spin" /> : null}
          {t("device.approve")}
        </Button>
        <Button
          className="h-11 flex-1 rounded-full"
          variant="outline"
          disabled={submitting}
          onClick={onDeny}
        >
          {t("device.deny")}
        </Button>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
      <dt className="text-muted-foreground shrink-0">{label}</dt>
      <dd className="min-w-0 text-right font-medium wrap-anywhere" dir="auto">
        {value}
      </dd>
    </div>
  );
}
