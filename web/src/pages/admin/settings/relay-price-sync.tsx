import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";

import { getRelayPriceReport, syncRelayPrices } from "@/api/admin/settings";
import type { RelayPriceItem, RelayPriceReport } from "@/api/admin/settings/type";
import { GLASS_PANEL } from "@/components/admin-ui/glass";
import { Tag, type TagTone } from "@/components/admin-ui/tag";
import { CreditAmount } from "@/components/credit-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { invalidateModelPrices } from "@/store/models";

import { useVisibleInterval } from "../ai/overview/use-visible-interval";
import { useAliveRef } from "../use-admin";

const tones: Record<RelayPriceItem["status"], TagTone> = {
  updated: "success",
  unchanged: "neutral",
  manual: "info",
  missing: "warning",
  invalid: "warning",
  source_error: "danger",
};

/** 点击同步优先于轮询，丢弃更早发出的读取结果。 */
function useRelayPrices() {
  const alive = useAliveRef();
  const pending = useRef<"sync" | "read" | null>(null);
  const sequence = useRef(0);
  const [report, setReport] = useState<RelayPriceReport>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<"read" | "sync">();
  const run = useCallback(
    (manual = false) => {
      if (pending.current === "sync" || (!manual && pending.current)) return;
      pending.current = manual ? "sync" : "read";
      const request = ++sequence.current;
      const task = manual ? syncRelayPrices() : getRelayPriceReport();
      void task
        .catch(() => null)
        .then((next) => {
          if (manual && next) invalidateModelPrices();
          if (request !== sequence.current) return;
          pending.current = null;
          if (!alive.current) return;
          if (manual) setSaving(false);
          if (next) {
            setReport(next);
            setFailure(undefined);
          } else {
            setFailure(manual ? "sync" : "read");
          }
        });
    },
    [alive],
  );
  useEffect(() => {
    run();
  }, [run]);
  useVisibleInterval(() => {
    if (report?.enabled) run();
  }, 60_000);
  const onClick = () => {
    if (report) setSaving(true);
    run(!!report);
  };
  return { report, saving, failure, onClick };
}

/** 按计费方式展示最近核价时的售价，更新时保留原价对照。 */
function RelayPrice({ item }: { item: RelayPriceItem }) {
  const { t } = useTranslation("admin");
  if (item.billing === "token") {
    return (
      <span className="text-xs tabular-nums">
        {t("pricing.relayToken", { input: item.input, output: item.output })}
      </span>
    );
  }
  if (!item.billing) return <span>—</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      {item.status === "updated" && (
        <del className="text-muted-foreground mr-1 tabular-nums">{item.before}</del>
      )}
      <CreditAmount>{item.amount}</CreditAmount>
      <span className="text-muted-foreground text-xs">
        {t(item.billing === "per_second" ? "pricing.relaySecond" : "pricing.relayCall")}
      </span>
    </span>
  );
}

/** 独立于人工设置表单，刷新结果不会重置未保存的加价率和汇率。 */
export function RelayPriceSync() {
  const { t, i18n } = useTranslation("admin");
  const { report, saving, failure, onClick } = useRelayPrices();
  if (!report && !failure) return null;
  if (report && !report.enabled) return null;
  const checked = report?.checked_at;
  const trigger = report?.trigger === "manual" ? t("pricing.relayManual") : t("pricing.relayAuto");
  return (
    <Card className={GLASS_PANEL}>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold">{t("pricing.relayTitle")}</h2>
            {report && (
              <p className="text-muted-foreground text-sm">
                {t("pricing.relayHint", { minutes: report.interval_minutes })}
              </p>
            )}
          </div>
          <Button type="button" disabled={saving} onClick={onClick}>
            <RefreshCw className={saving ? "animate-spin" : undefined} />
            {t(
              !report ? "pricing.relayRetry" : saving ? "pricing.relayBusy" : "pricing.relayAction",
            )}
          </Button>
        </div>
        {failure && (
          <p role="alert" className="text-destructive text-sm">
            {t(failure === "read" ? "pricing.relayReadFailed" : "pricing.relaySyncFailed")}
          </p>
        )}
        {report && (
          <div>
            <p aria-live="polite" className="text-muted-foreground pb-2 text-xs tabular-nums">
              {checked
                ? t("pricing.relayLast", {
                    trigger,
                    time: new Date(checked).toLocaleString(i18n.language),
                  })
                : t("pricing.relayWaiting")}
            </p>
            <ul className="divide-border divide-y border-t">
              {report.items.map((item) => (
                <li
                  key={item.key}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-3 sm:grid-cols-[minmax(10rem,1fr)_auto_minmax(8rem,auto)]"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium break-words">{item.label}</p>
                    {item.source && <p className="text-muted-foreground text-xs">{item.source}</p>}
                  </div>
                  <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-auto">
                    <RelayPrice item={item} />
                  </div>
                  <Tag tone={tones[item.status]} className="justify-self-end">
                    {t(`pricing.relayStatus.${item.status}`)}
                  </Tag>
                </li>
              ))}
            </ul>
            {report.items.some((item) => item.billing === "token") && (
              <p className="text-muted-foreground text-xs">{t("pricing.relayTokenHint")}</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
