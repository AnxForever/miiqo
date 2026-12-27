import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AccountStage } from "@/components/miiqo/account-stage";
import { WritingLight } from "@/components/miiqo/writing-light";
import { usePageTitle } from "@/hooks/use-page-title";
import { formatPageTitle } from "@/utils/page-title";
import { useLocation, useNavigate, useSearchParams } from "react-router";

import {
  approveCLIDevice,
  denyCLIDevice,
  getCLIDevice,
  type CLIDeviceInfo,
} from "@/api/auth/cli-device";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUsername } from "@/components/canvas-workbench/canvas-account-toolbar";
import { useMeStore } from "@/store/me";
import { classifyDescribeError, deviceView, type DeviceView } from "@/utils/cli/authorize";
import { ApiError } from "@/utils/requests/request";

import { AuthorizeConfirm } from "./authorize-confirm";

/** 页面阶段：输入码 / 读取中 / 读不到，以及申请本身的几种画面 */
type Phase = "input" | "loading" | "error" | DeviceView;

/**
 * 命令行登录的授权页：CLI 申请一对码后把用户引到这里，用户确认后命令行才拿到令牌。
 *
 * 这一页不接收密码、也不签发令牌——令牌只在命令行轮询时下发，页面只做「同意 / 拒绝」。
 * 路由要求已登录：授权的就是当前账号。用户码可以从 URL 带进来读申请信息，
 * 但不论怎么进来，同意前都要手动输入终端里的码（见 AuthorizeConfirm）。
 */
export default function CLIAuthorize() {
  const [params] = useSearchParams();
  const queryCode = params.get("code")?.trim() ?? "";
  return <Authorization key={queryCode} queryCode={queryCode} />;
}

function Authorization({ queryCode }: { queryCode: string }) {
  const { t } = useTranslation("auth");
  const [request, setRequest] = useState(() =>
    queryCode ? { value: queryCode, fromLink: true } : null,
  );
  const navigate = useNavigate();
  const location = useLocation();
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [device, setDevice] = useState<CLIDeviceInfo | null>(null);
  const [phase, setPhase] = useState<Phase>(queryCode ? "loading" : "input");
  const [errorText, setErrorText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const tokenUsername = useUsername();
  const account = useMeStore((state) => state.me?.username) ?? tokenUsername ?? "";

  /** 登录态失效（令牌过期，请求层已清掉）：回登录页，登录后回到这一页并带着 code */
  const toLogin = useCallback(() => {
    const next = `${location.pathname}${location.search}${location.hash}`;
    navigate(`/login?next=${encodeURIComponent(next)}`, { replace: true });
  }, [location.pathname, location.search, location.hash, navigate]);

  /** 链接只读取申请。手输的码才带进确认框，旧申请晚到时不能覆盖当前内容。 */
  useEffect(() => {
    if (!request) return;
    let active = true;
    void getCLIDevice(request.value).then(
      (info) => {
        if (!active) return;
        setDevice(info);
        setTyped(request.fromLink ? "" : request.value);
        setPhase(deviceView(info.status));
      },
      (error) => {
        if (!active) return;
        const failure = classifyDescribeError(error);
        if (failure.kind === "login") {
          toLogin();
          return;
        }
        setDevice(null);
        setErrorText(failure.message);
        setPhase("error");
      },
    );
    return () => {
      active = false;
    };
  }, [request, toLogin]);

  const decide = async (allow: boolean) => {
    if (!device || submitting) return;
    setSubmitting(true);
    try {
      if (allow) {
        await approveCLIDevice(device.user_code);
        setPhase("approved");
      } else {
        await denyCLIDevice(device.user_code);
        setPhase("denied");
      }
    } catch (error) {
      // 失败原因已由请求层弹出；只有登录态失效需要页面自己带用户去登录
      if (error instanceof ApiError && error.status === 401) toLogin();
    } finally {
      setSubmitting(false);
    }
  };

  const result =
    phase === "approved" || phase === "consumed" || phase === "denied" || phase === "expired"
      ? phase
      : null;
  const title = result ? t(`device.${result}`) : t("device.title");
  usePageTitle(formatPageTitle(title));
  return (
    <AccountStage
      title={title}
      subtitle={result ? undefined : t("device.intro")}
      pose={result ? (result === "approved" ? "wave" : "fail") : "monitor"}
    >
      {phase === "input" || phase === "loading" || phase === "error" ? (
        <form
          className="flex flex-col gap-3"
          aria-busy={phase === "loading"}
          onSubmit={(event) => {
            event.preventDefault();
            if (phase === "loading" || !code.trim()) return;
            setPhase("loading");
            setRequest({ value: code.trim(), fromLink: false });
          }}
        >
          <label className="text-sm" htmlFor="cli-user-code">
            {t("device.code")}
          </label>
          <div className="relative">
            <WritingLight />
            <Input
              id="cli-user-code"
              disabled={phase === "loading"}
              aria-invalid={phase === "error"}
              aria-describedby={phase === "error" ? "cli-code-error" : undefined}
              className="h-12 rounded-xl font-mono text-base tracking-widest"
              autoCapitalize="characters"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="XXXX-XXXX"
              autoComplete="off"
              autoFocus
              spellCheck={false}
            />
          </div>
          {phase === "error" ? (
            <p role="alert" id="cli-code-error" className="text-destructive text-sm">
              {errorText}
            </p>
          ) : null}
          <Button
            type="submit"
            className="h-11 rounded-full"
            disabled={phase === "loading" || !code.trim()}
          >
            {phase === "loading" ? <Loader2 className="size-4 motion-safe:animate-spin" /> : null}
            {t("device.continue")}
          </Button>
        </form>
      ) : null}

      {phase === "confirm" && device ? (
        <AuthorizeConfirm
          device={device}
          account={account}
          typed={typed}
          submitting={submitting}
          onTypedChange={setTyped}
          onApprove={() => void decide(true)}
          onDeny={() => void decide(false)}
        />
      ) : null}

      {result && (
        <p role="status" className="text-muted-foreground text-sm leading-relaxed">
          {t(`device.${result}Hint`)}
        </p>
      )}
    </AccountStage>
  );
}
