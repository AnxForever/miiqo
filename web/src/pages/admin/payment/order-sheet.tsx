import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { closePaymentOrder, getPaymentOrder, queryPaymentOrder } from "@/api/admin/payment";
import type {
  PaymentChannel,
  PaymentNotification,
  PaymentOrderBrief,
  PaymentOrderDetail,
} from "@/api/admin/payment/type.d";
import carrot from "@/assets/miiqo-carrot.webp";
import { errorMessage } from "@/utils/admin/errors";
import { CopyButton } from "@/components/admin-ui/copy-button";
import { ConfirmDialog } from "@/components/admin-ui/confirm-dialog";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@/components/admin-ui/description-list";
import { EmptyState, EmptyStateActions, EmptyStateTitle } from "@/components/admin-ui/empty-state";
import { FoldableCode } from "@/components/admin-ui/foldable-code";
import { Notice } from "@/components/admin-ui/notice";
import { ReasonTooltip } from "@/components/admin-ui/reason-tooltip";
import { Tag } from "@/components/admin-ui/tag";
import {
  Timeline,
  TimelineContent,
  TimelineHeader,
  TimelineIndicator,
  TimelineItem,
} from "@/components/admin-ui/timeline";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/admin-ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  closeBlockReason,
  closeUpstreamWarning,
  formatPayload,
  notifyResultTag,
  orderStatusTag,
  orderTimeline,
  queryBlockReason,
} from "@/utils/admin/payment/order";
import { METHOD_LABEL } from "@/utils/admin/payment/settings";
import { formatAbsolute } from "@/utils/admin/user-rules";
import { formatCredits, formatYuan } from "@/utils/payment/format";

import { useAliveRef, type LoadStatus } from "../use-admin";

/** 时间线节点的圆点颜色：入账绿、异常红、其余默认 */
const TIMELINE_TONE = {
  default: "",
  success: "border-emerald-500/60 text-emerald-600 dark:text-emerald-400",
  danger: "border-red-500/60 text-red-600 dark:text-red-400",
} as const;

/**
 * 订单详情抽屉的内容：进抽屉读一次详情（订单 + 渠道通知记录）；
 * 「查单」「关单」成功后重新读详情并通知外面刷新列表。
 * 查单仅待支付 / 已关闭可用，且渠道要能查单；关单仅待支付可用，确认框写明会先向渠道查单、已付款则直接入账。
 * 禁用的按钮不隐藏，悬停写明原因。请求错误的全局提示由拦截器弹，这里不重复。
 * @param orderNo 订单号
 * @param channels 渠道列表（取该订单渠道的查单 / 关单能力）
 * @param onChanged 查单或关单成功，外面刷新订单列表
 */
function OrderSheetBody({
  orderNo,
  channels,
  onChanged,
}: {
  orderNo: string;
  channels: PaymentChannel[];
  onChanged: () => void;
}) {
  const { t } = useTranslation("admin");
  const aliveRef = useAliveRef();
  const [detail, setDetail] = useState<PaymentOrderDetail | null>(null);
  const [status, setStatus] = useState<LoadStatus>("loading");
  type Action = "query" | "confirm" | "close" | "refresh";
  const action = useRef<Action | null>(null);
  const [pending, setPending] = useState<Action | null>(null);
  const [closeError, setCloseError] = useState("");
  const [stale, setStale] = useState(false);
  const requestId = useRef(0);

  // 同一帧可能先后收到键盘与指针事件，先锁住操作，再交给 React 显示状态。
  const changeAction = (next: Action | null) => {
    action.current = next;
    if (aliveRef.current) setPending(next);
  };

  const load = useCallback(() => {
    const id = ++requestId.current;
    return getPaymentOrder(orderNo).then(
      (next) => {
        if (!aliveRef.current || id !== requestId.current) return;
        setDetail(next);
        setStale(false);
        setStatus("ready");
      },
      () => {
        if (!aliveRef.current || id !== requestId.current) return;
        // 操作已完成时保留接口刚确认的状态，重试只刷新详情。
        setStale(true);
        setStatus((prev) => (prev === "ready" ? prev : "error"));
      },
    );
  }, [aliveRef, orderNo]);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = async () => {
    if (action.current) return;
    changeAction("refresh");
    if (!detail) setStatus("loading");
    await load();
    changeAction(null);
  };

  if (status === "loading") {
    return (
      <div className="flex flex-col gap-3 p-4" aria-busy="true">
        <Skeleton className="h-6 w-48 motion-reduce:animate-none" />
        <Skeleton className="h-40 rounded-2xl motion-reduce:animate-none" />
        <Skeleton className="h-32 rounded-xl motion-reduce:animate-none" />
      </div>
    );
  }
  if (status === "error" || !detail) {
    return (
      <div className="p-4">
        <EmptyState>
          <EmptyStateTitle className="text-destructive">
            {t("payment.ui.ordersFailed")}
          </EmptyStateTitle>
          <EmptyStateActions>
            <Button variant="outline" size="sm" onClick={() => void retry()}>
              {t("payment.ui.retry")}
            </Button>
          </EmptyStateActions>
        </EmptyState>
      </div>
    );
  }

  const channel = channels.find((item) => item.provider === detail.provider);
  const tag = orderStatusTag(detail);
  const queryReason = queryBlockReason(detail, channel);
  const closeReason = closeBlockReason(detail);
  const upstreamWarning = closeUpstreamWarning(channel);

  const run = async (kind: "query" | "close") => {
    const closing = kind === "close";
    if (stale || (closing ? closeReason : queryReason)) return;
    if (action.current !== (closing ? "confirm" : null)) return;
    changeAction(kind);
    setCloseError("");
    const request = closing ? closePaymentOrder : queryPaymentOrder;
    let result: PaymentOrderBrief;
    try {
      result = await request(detail.order_no);
    } catch (error) {
      if (closing && aliveRef.current)
        setCloseError(errorMessage(error, t("shared.operationFailed")));
      changeAction(closing ? "confirm" : null);
      return;
    }
    // 即使管理员在请求期间收起了详情，外面的订单列表也要同步。
    onChanged();
    if (!aliveRef.current) return;
    const updated = { ...detail, status: result.status };
    setDetail(updated);
    changeAction("refresh");
    const credited = closing && result.status === "credited";
    toast.success(
      credited
        ? t("payment.ui.closeSettled")
        : t(closing ? "payment.ui.closeCompleted" : "payment.ui.queryCompleted", {
            status: orderStatusTag(updated).label,
          }),
    );
    await load();
    changeAction(null);
  };

  const confirmClose = () => {
    if (action.current || closeReason || stale) return;
    setCloseError("");
    changeAction("confirm");
  };

  const timeline = orderTimeline(detail);

  return (
    <>
      {stale && (
        <Notice
          tone="warning"
          className="mx-4 mb-3 w-auto shrink-0 flex-wrap items-center"
          action={
            <Button variant="outline" size="sm" disabled={!!pending} onClick={() => void retry()}>
              {pending === "refresh" && (
                <Loader2 aria-hidden className="motion-safe:animate-spin" />
              )}
              {t("payment.ui.reloadDetail")}
            </Button>
          }
        >
          {t("payment.ui.stale")}
        </Notice>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 pb-5 wrap-anywhere [scrollbar-width:thin]">
        {tag.hint && detail.status === "abnormal" && (
          <Notice tone="danger" title={t("payment.ui.abnormalTitle", { reason: tag.hint })}>
            {t("payment.ui.abnormalOrderHint")}
          </Notice>
        )}
        {detail.status === "create_failed" && detail.fail_reason && (
          <Notice tone="warning" title={t("payment.ui.providerOrderFailed")}>
            {detail.fail_reason}
          </Notice>
        )}

        <section aria-label={t("payment.ui.orderInfo")} className="min-w-0">
          <div className="border-border bg-muted/35 mb-5 overflow-hidden rounded-2xl border bg-linear-to-br from-orange-300/10 to-transparent p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted-foreground text-xs">{t("payment.ui.amountDue")}</span>
              <Tag tone={tag.tone} className="max-w-full wrap-anywhere whitespace-normal">
                {tag.label}
              </Tag>
            </div>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
              {formatYuan(detail.amount_fen)}
            </p>
            <div className="border-border mt-3 grid grid-cols-2 gap-3 border-t pt-3">
              <div>
                <p className="text-muted-foreground text-xs">{t("payment.ui.reportedPayment")}</p>
                <p
                  className={cn(
                    "mt-1 font-medium tabular-nums",
                    detail.paid_amount_fen > 0 &&
                      detail.paid_amount_fen !== detail.amount_fen &&
                      "text-destructive",
                  )}
                >
                  {detail.paid_amount_fen > 0 ? formatYuan(detail.paid_amount_fen) : "—"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">
                  {t(
                    detail.status === "credited"
                      ? "payment.ui.creditedCredits"
                      : "payment.ui.packageCredits",
                  )}
                </p>
                <p className="mt-1 flex items-center gap-1 font-medium tabular-nums">
                  <img src={carrot} alt="" width={18} height={18} className="shrink-0" />
                  {formatCredits(detail.credits)}
                </p>
              </div>
            </div>
          </div>
          <h3 className="mb-3 text-sm font-semibold">{t("payment.ui.orderInfo")}</h3>
          <DescriptionList className="grid-cols-2 md:grid-cols-2 2xl:grid-cols-2">
            <DescriptionItem>
              <DescriptionTerm>{t("payment.ui.user")}</DescriptionTerm>
              <DescriptionDetails>
                {detail.username || "—"}
                <span className="text-muted-foreground text-xs font-normal">#{detail.user_id}</span>
              </DescriptionDetails>
            </DescriptionItem>
            <DescriptionItem>
              <DescriptionTerm>{t("payment.ui.product")}</DescriptionTerm>
              <DescriptionDetails>{detail.product_name}</DescriptionDetails>
            </DescriptionItem>
            <DescriptionItem>
              <DescriptionTerm>{t("payment.ui.method")}</DescriptionTerm>
              <DescriptionDetails>
                {METHOD_LABEL[detail.method] ?? detail.method}
              </DescriptionDetails>
            </DescriptionItem>
            <DescriptionItem>
              <DescriptionTerm>{t("payment.ui.channel")}</DescriptionTerm>
              <DescriptionDetails>
                {detail.provider_name || detail.provider}
                <span className="text-muted-foreground text-xs font-normal">
                  {t("payment.ui.configVersion", { version: detail.channel_version })}
                </span>
              </DescriptionDetails>
            </DescriptionItem>
            <DescriptionItem className="col-span-2">
              <DescriptionTerm>{t("payment.ui.tradeNumber")}</DescriptionTerm>
              <DescriptionDetails className="font-mono text-xs break-all">
                <span className="min-w-0 flex-1 select-all">{detail.provider_trade_no || "—"}</span>
                {detail.provider_trade_no && (
                  <CopyValue label={t("payment.ui.copyTrade")} value={detail.provider_trade_no} />
                )}
              </DescriptionDetails>
            </DescriptionItem>
            <DescriptionItem className="col-span-2">
              <DescriptionTerm>{t("payment.ui.expiry")}</DescriptionTerm>
              <DescriptionDetails className="tabular-nums">
                {formatAbsolute(detail.expires_at)}
              </DescriptionDetails>
            </DescriptionItem>
          </DescriptionList>
        </section>

        <section aria-label={t("payment.ui.statusTimeline")}>
          <h3 className="mb-3 text-sm font-semibold">{t("payment.ui.statusTimeline")}</h3>
          <Timeline>
            {timeline.map((entry) => (
              <TimelineItem className="gap-3 pb-3" key={entry.key}>
                <TimelineIndicator className={TIMELINE_TONE[entry.tone]}>
                  <span className="size-1.5 rounded-full bg-current" />
                </TimelineIndicator>
                <TimelineContent className="pt-1">
                  <TimelineHeader className="flex-col items-start justify-between gap-x-3 gap-y-1 sm:flex-row sm:items-center">
                    <span className="text-sm font-medium">{entry.label}</span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {entry.at ? formatAbsolute(entry.at) : ""}
                    </span>
                  </TimelineHeader>
                </TimelineContent>
              </TimelineItem>
            ))}
          </Timeline>
        </section>

        <section aria-label={t("payment.ui.notifications")}>
          <h3 className="mb-3 text-sm font-semibold">
            {t("payment.ui.notifications")}
            <span className="text-muted-foreground ml-1.5 font-normal tabular-nums">
              {detail.notifications.length}
            </span>
          </h3>
          {detail.notifications.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("payment.ui.noNotifications")}</p>
          ) : (
            <ul className="flex min-w-0 flex-col gap-2">
              {detail.notifications.map((note) => (
                <ProviderNotice key={note.id} note={note} />
              ))}
            </ul>
          )}
        </section>
      </div>
      <SheetFooter className="shrink-0 flex-row flex-wrap justify-end border-t">
        <ReasonTooltip reason={queryReason}>
          <Button
            variant="outline"
            disabled={!!queryReason || !!pending || stale}
            onClick={() => void run("query")}
          >
            {pending === "query" ? (
              <Loader2 aria-hidden className="motion-safe:animate-spin" />
            ) : (
              <RefreshCw aria-hidden />
            )}
            {t(pending === "query" ? "payment.ui.pendingLookup" : "payment.ui.queryOrder")}
          </Button>
        </ReasonTooltip>
        <ReasonTooltip reason={closeReason}>
          <Button
            variant="destructive"
            disabled={!!closeReason || !!pending || stale}
            onClick={confirmClose}
          >
            {t("payment.ui.closeOrder")}
          </Button>
        </ReasonTooltip>
      </SheetFooter>
      <ConfirmDialog
        open={pending === "confirm" || pending === "close"}
        title={t("payment.ui.closeOrderConfirm", { number: detail.order_no })}
        description={
          <>
            <p>{t("payment.ui.closeOrderDescription")}</p>
            {upstreamWarning && (
              <p className="mt-2 wrap-anywhere text-amber-700 dark:text-amber-400">
                {upstreamWarning}
              </p>
            )}
          </>
        }
        confirmLabel={t(pending === "close" ? "payment.ui.closing" : "payment.ui.closeOrder")}
        destructive
        error={closeError}
        busy={pending === "close"}
        onConfirm={() => void run("close")}
        onCancel={() => {
          if (action.current === "confirm") changeAction(null);
        }}
      />
    </>
  );
}

function CopyValue({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation("admin");
  return (
    <CopyButton
      key={value}
      text={value}
      label={label}
      iconOnly
      className="size-7 shrink-0 rounded-lg"
      onError={() => toast.error(t("payment.ui.copiedFailed"))}
    />
  );
}

function ProviderNotice({ note }: { note: PaymentNotification }) {
  const { t } = useTranslation("admin");
  const tag = notifyResultTag(note.result);
  const [open, setOpen] = useState(false);
  const hasPayload = !!note.payload && Object.keys(note.payload).length > 0;
  const text = open && hasPayload ? formatPayload(note.payload) : "";
  return (
    <li className="min-w-0">
      <details
        className="group/notification border-border rounded-xl border open:bg-muted/20"
        onToggle={(e) => setOpen(e.currentTarget.open)}
      >
        <summary className="hover:bg-muted/50 flex cursor-pointer list-none flex-wrap items-center gap-2 rounded-xl p-3 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
          <Tag tone={tag.tone} className="max-w-full min-w-0 wrap-anywhere whitespace-normal">
            {tag.label}
          </Tag>
          <time
            dateTime={note.received_at}
            className="text-muted-foreground flex-1 text-xs tabular-nums"
          >
            {formatAbsolute(note.received_at)}
          </time>
          <ChevronDown
            aria-hidden
            className="text-muted-foreground size-4 shrink-0 transition-transform duration-150 group-open/notification:rotate-180 motion-reduce:transition-none"
          />
        </summary>
        <div className="space-y-2 px-3 pb-3">
          {note.event_key && (
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-muted-foreground text-xs">{t("payment.ui.eventKey")}</p>
                <code className="mt-1 block text-xs leading-relaxed wrap-anywhere select-all">
                  {note.event_key}
                </code>
              </div>
              <CopyValue value={note.event_key} label={t("payment.ui.copyKey")} />
            </div>
          )}
          {hasPayload ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground text-xs">{t("payment.ui.payload")}</span>
                {open && <CopyValue value={text} label={t("payment.ui.copyPayload")} />}
              </div>
              {open && (
                <FoldableCode
                  className="min-w-0 [&_pre]:max-h-[min(35dvh,20rem)] [&_pre]:overscroll-contain"
                  text={text}
                  maxChars={190}
                />
              )}
            </div>
          ) : (
            <p className="text-muted-foreground py-1 text-xs">{t("payment.ui.payloadEmpty")}</p>
          )}
        </div>
      </details>
    </li>
  );
}

/**
 * 订单详情抽屉。每次打开（或换订单）内容重新挂载并重新读详情。
 * @param orderNo 订单号；关闭动画期间保持上一次的订单号，避免内容先消失
 * @param open 是否打开
 * @param channels 渠道列表（取查单 / 关单能力）
 * @param onClose 关闭
 * @param onChanged 查单或关单成功，外面刷新订单列表
 */
export function OrderSheet({
  orderNo,
  open,
  channels,
  onClose,
  onChanged,
}: {
  orderNo: string | null;
  open: boolean;
  channels: PaymentChannel[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation("admin");
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="gap-0 motion-reduce:transition-none data-[side=right]:sm:max-w-[560px]">
        <SheetHeader className="shrink-0 gap-1 pr-12">
          <SheetTitle>{t("payment.ui.orderDetails")}</SheetTitle>
          <div className="flex min-w-0 items-center gap-1.5">
            <SheetDescription className="min-w-0 font-mono text-xs wrap-anywhere select-all">
              {orderNo}
            </SheetDescription>
            {orderNo && <CopyValue value={orderNo} label={t("payment.ui.copyNumber")} />}
          </div>
        </SheetHeader>
        {orderNo && (
          <OrderSheetBody
            key={orderNo}
            orderNo={orderNo}
            channels={channels}
            onChanged={onChanged}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
