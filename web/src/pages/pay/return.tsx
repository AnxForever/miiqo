import { useTranslation } from "react-i18next";
import { useEffect, useState, useRef } from "react";
import { CircleCheckBig, CircleHelp, CircleSlash, Loader2, OctagonAlert } from "lucide-react";
import { Link, useLocation } from "react-router";

import { AccountStage } from "@/components/miiqo/account-stage";
import { ApiError } from "@/utils/requests/request";
import { usePageTitle } from "@/hooks/use-page-title";
import { formatPageTitle } from "@/utils/page-title";
import { checkPaymentOrder, getPaymentOrder } from "@/api/payment";
import type { OrderDto } from "@/api/payment/type";
import { Button } from "@/components/ui/button";
import { useCreditsStore } from "@/store/credits";
import { describeReturn, parseReturnOrderNo, type ReturnNotice } from "@/utils/payment/return";
import { getToken } from "@/utils/storage/token";

/** 提示类型对应的图标 */
const ICONS: Record<ReturnNotice["kind"], { icon: typeof CircleCheckBig; className: string }> = {
  success: { icon: CircleCheckBig, className: "text-status-success" },
  waiting: { icon: Loader2, className: "text-muted-foreground motion-safe:animate-spin" },
  closed: { icon: CircleSlash, className: "text-muted-foreground" },
  abnormal: { icon: OctagonAlert, className: "text-destructive" },
  unknown: { icon: CircleHelp, className: "text-muted-foreground" },
};

/**
 * 付款完成后渠道把浏览器跳回这里（支付宝、易支付这类跳转类渠道）。
 * 这一页只是落地页，不是支付成功的依据：先读一次订单，还没到账就主动向渠道查一次单（回调可能还在路上）。
 * 要登录才能查订单，没登录就只提示回原页面查看。
 */
export default function PayReturn() {
  const { search } = useLocation();
  const orderNo = parseReturnOrderNo(search);
  const loggedIn = !!getToken();
  return (
    <PaymentResult key={String(loggedIn) + ":" + orderNo} orderNo={orderNo} loggedIn={loggedIn} />
  );
}

function PaymentResult({ orderNo, loggedIn }: { orderNo: string | null; loggedIn: boolean }) {
  const { t } = useTranslation("payment");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    attempt: number;
    order: OrderDto | null;
    offline: boolean;
  } | null>(null);
  const loading = !!orderNo && loggedIn && result?.attempt !== attempt;
  const checked = useRef(false);

  useEffect(() => {
    if (!orderNo || !loggedIn) return;
    let alive = true;
    (async () => {
      try {
        let current = await getPaymentOrder(orderNo);
        if (!alive) return;
        // 整次回跳最多主动查一次渠道。重复刷新只读后台订单，避免短时间多次触发渠道查单。
        if (current.status === "pending" && !checked.current) {
          checked.current = true;
          current = await checkPaymentOrder(orderNo).catch(() => current);
        }
        if (!alive) return;
        setResult({ attempt, order: current, offline: false });
        if (current.status === "credited") void useCreditsStore.getState().refresh();
      } catch (error) {
        if (alive)
          setResult({
            attempt,
            order: null,
            offline: !(error instanceof ApiError && error.status === 404),
          });
      }
    })();
    return () => {
      alive = false;
    };
  }, [orderNo, loggedIn, attempt]);

  const notice: ReturnNotice =
    !loggedIn && orderNo
      ? { kind: "unknown", title: t("loginFirst"), detail: t("loginHint") }
      : result?.offline
        ? { kind: "unknown", title: t("queryFailed"), detail: t("queryHint") }
        : describeReturn(result?.order ?? null);
  const { icon: Icon, className } = ICONS[loading ? "waiting" : notice.kind];

  const heading = loading ? t("waiting") : notice.title;
  usePageTitle(formatPageTitle(heading));
  const next = orderNo
    ? "/login?next=" + encodeURIComponent("/pay/return?order_no=" + orderNo)
    : "/login";
  const canRetry = result?.offline || notice.kind === "waiting";
  const pose = loading
    ? "monitor"
    : notice.kind === "success"
      ? "wallet"
      : notice.kind === "waiting"
        ? "monitor"
        : "fail";
  return (
    <AccountStage title={heading} pose={pose}>
      <div className="bg-muted/50 flex gap-3 rounded-2xl p-4" role="status">
        <Icon className={`mt-0.5 size-5 shrink-0 ${className}`} aria-hidden />
        <p className="text-sm leading-relaxed wrap-anywhere">
          {loading ? t("wait") : notice.detail}
        </p>
      </div>
      {canRetry && (
        <Button
          className="h-11 rounded-full"
          disabled={loading}
          onClick={() => setAttempt((n) => n + 1)}
        >
          {loading ? t("waiting") : t("refreshOrder")}
        </Button>
      )}
      <Button
        className="h-11 rounded-full"
        variant={canRetry ? "outline" : "default"}
        nativeButton={false}
        render={<Link to={loggedIn ? "/" : next} />}
      >
        {loggedIn ? t("home") : t("login")}
      </Button>
      <p className="text-muted-foreground text-center text-xs">{t("closeTab")}</p>
    </AccountStage>
  );
}
