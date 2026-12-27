import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  AlertTriangle,
  Carrot,
  CircleCheck,
  Download,
  RefreshCw,
  Users,
} from "lucide-react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link } from "react-router";
import { MotionConfig } from "motion/react";

import { getOperationsOverview } from "@/api/admin/operations";
import type { OperationsOverview } from "@/api/admin/operations/type";
import { GLASS_PANEL, GlassSegmented } from "@/components/admin-ui/glass";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderHeading,
  PageHeaderTitle,
} from "@/components/admin-ui/page-header";
import {
  StatCard,
  StatCardHint,
  StatCardLabel,
  StatCardUnit,
  StatCardValue,
} from "@/components/admin-ui/stat-card";
import { Tag } from "@/components/admin-ui/tag";
import { DataPage } from "@/components/admin-ui/data-panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ChromeButton, ChromePill, ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { cn } from "@/lib/utils";
import { formatCredits, formatYuan } from "@/utils/payment/format";
import {
  operationsCsv,
  operationsSuccessRate,
  type OperationsDays,
} from "@/utils/admin/operations";

const PERIODS: ReadonlyArray<{ value: OperationsDays; label: string }> = [
  { value: 7, label: "7" },
  { value: 30, label: "30" },
];

function formatPercent(value: number | null): string {
  return value === null ? "—" : `${value.toFixed(value >= 10 ? 0 : 1)}%`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "Asia/Shanghai",
  }).format(new Date(`${value}T00:00:00+08:00`));
}

function downloadOperationsCsv(
  data: OperationsOverview,
  labels: readonly [string, string, string, string, string, string],
  fileLabel: string,
) {
  const blob = new Blob([operationsCsv(data.daily, labels)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${fileLabel}-${data.period.days}d.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function LoadingState() {
  return (
    <div className="grid gap-4" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-32 rounded-3xl" />
        ))}
      </div>
      <Skeleton className="h-[26rem] rounded-3xl" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-3xl" />
        <Skeleton className="h-72 rounded-3xl" />
      </div>
    </div>
  );
}

function OperationsChart({ data }: { data: OperationsOverview["daily"] }) {
  const { t } = useTranslation("admin");
  const chartData = useMemo(
    () => data.map((row) => ({ ...row, revenue_yuan: row.revenue_fen / 100 })),
    [data],
  );
  return (
    <div className="h-[20rem] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
          <defs>
            <linearGradient id="operations-revenue" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.34} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chrome-border)" />
          <XAxis
            dataKey="date"
            tickFormatter={formatDate}
            tickLine={false}
            axisLine={false}
            tickMargin={10}
          />
          <YAxis
            yAxisId="revenue"
            tickFormatter={(value) => `¥${value}`}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          <YAxis yAxisId="credits" orientation="right" hide />
          <Tooltip
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
              if (!active || !row) return null;
              return (
                <div className="bg-popover ring-border rounded-2xl px-3 py-2 text-xs shadow-xl ring-1">
                  <div className="mb-1 font-medium">{row.date}</div>
                  <div className="text-muted-foreground flex gap-4">
                    <span>{t("operations.revenue")}</span>
                    <span className="text-foreground font-medium tabular-nums">
                      {formatYuan(row.revenue_fen)}
                    </span>
                  </div>
                  <div className="text-muted-foreground flex gap-4">
                    <span>{t("operations.chargedCredits")}</span>
                    <span className="text-foreground font-medium tabular-nums">
                      {formatCredits(row.charged_credits)}
                    </span>
                  </div>
                </div>
              );
            }}
          />
          <Bar
            yAxisId="revenue"
            dataKey="revenue_yuan"
            fill="var(--chart-1)"
            fillOpacity={0.78}
            radius={[6, 6, 0, 0]}
          />
          <Area
            yAxisId="credits"
            type="monotone"
            dataKey="charged_credits"
            stroke="var(--credit)"
            fill="url(#operations-revenue)"
            strokeWidth={2}
          />
          <Line
            yAxisId="revenue"
            type="monotone"
            dataKey="revenue_yuan"
            stroke="var(--chart-2)"
            strokeWidth={2}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function AttentionRow({
  label,
  count,
  to,
  tone = "neutral",
}: {
  label: string;
  count: number;
  to: string;
  tone?: "neutral" | "warning" | "danger";
}) {
  const toneClass =
    tone === "danger"
      ? "text-destructive"
      : tone === "warning"
        ? "text-status-warning"
        : "text-foreground";
  return (
    <Link
      to={to}
      className="hover:bg-chrome-hover focus-visible:ring-ring/50 flex items-center gap-3 rounded-2xl px-3 py-2.5 outline-none transition-colors focus-visible:ring-2"
    >
      <span className={cn("size-2 rounded-full bg-current", toneClass)} />
      <span className="flex-1 text-sm">{label}</span>
      <span className={cn("font-mono text-sm tabular-nums", toneClass)}>
        {count.toLocaleString()}
      </span>
    </Link>
  );
}

function OperationsError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation("admin");
  return (
    <div
      className={cn(
        GLASS_PANEL,
        "flex min-h-64 flex-col items-center justify-center gap-3 p-6 text-center",
      )}
    >
      <AlertTriangle className="text-destructive size-6" />
      <p className="font-medium">{t("operations.loadFailed")}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("operations.retry")}
      </Button>
    </div>
  );
}

/** 经营后台首页：收入、用户增长、胡萝卜消耗与待处理事项集中在一个只读看板里。 */
export default function OperationsPage() {
  const { t } = useTranslation("admin");
  const [days, setDays] = useState<OperationsDays>(7);
  const [data, setData] = useState<OperationsOverview | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);
  const load = useCallback(
    async (nextDays = days, silent = false) => {
      const requestId = ++request.current;
      if (silent) setRefreshing(true);
      try {
        const next = await getOperationsOverview(nextDays);
        if (requestId !== request.current) return;
        setData(next);
        setStatus("ready");
      } catch {
        if (requestId === request.current) {
          setStatus((current) => (current === "ready" ? current : "error"));
        }
      } finally {
        if (requestId === request.current) setRefreshing(false);
      }
    },
    [days],
  );
  useEffect(() => {
    void Promise.resolve().then(() => load(days));
    return () => {
      request.current += 1;
    };
  }, [days, load]);

  const csvLabels = [
    t("operations.date"),
    t("operations.revenue"),
    t("operations.paidOrders"),
    t("operations.paidUsers"),
    t("operations.newUsers"),
    t("operations.chargedCredits"),
  ] as const;

  return (
    <MotionConfig reducedMotion="user">
      <DataPage>
        <div className="h-full overflow-y-auto">
          <main className="px-4 py-6 lg:px-6">
            <PageHeader>
              <PageHeaderHeading>
                <PageHeaderTitle>{t("operations.title")}</PageHeaderTitle>
                <p className="text-muted-foreground mt-1 text-sm">{t("operations.subtitle")}</p>
              </PageHeaderHeading>
              <PageHeaderActions>
                <GlassSegmented
                  id="operations-period"
                  label={t("operations.period")}
                  value={days}
                  onValueChange={(value) => {
                    setStatus("loading");
                    setDays(value as OperationsDays);
                  }}
                  items={PERIODS.map((period) => ({
                    value: period.value,
                    label: t("operations.lastDays", { days: period.label }),
                  }))}
                />
                {data && (
                  <ChromePill>
                    <ChromeTooltip label={t("operations.export")} side="bottom">
                      <ChromeButton
                        aria-label={t("operations.export")}
                        onClick={() =>
                          downloadOperationsCsv(data, csvLabels, t("operations.fileName"))
                        }
                      >
                        <Download />
                      </ChromeButton>
                    </ChromeTooltip>
                    <ChromeTooltip label={t("operations.refresh")} side="bottom">
                      <ChromeButton
                        aria-label={t("operations.refresh")}
                        disabled={refreshing}
                        onClick={() => void load(days, true)}
                      >
                        <RefreshCw className={cn(refreshing && "animate-spin")} />
                      </ChromeButton>
                    </ChromeTooltip>
                  </ChromePill>
                )}
              </PageHeaderActions>
            </PageHeader>

            {status === "loading" && !data ? (
              <LoadingState />
            ) : status === "error" && !data ? (
              <OperationsError
                onRetry={() => {
                  setStatus("loading");
                  void load(days);
                }}
              />
            ) : data ? (
              <div className="grid gap-4">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <StatCard>
                    <StatCardLabel>
                      <Activity />
                      {t("operations.revenue")}
                    </StatCardLabel>
                    <StatCardValue>{formatYuan(data.summary.revenue_fen)}</StatCardValue>
                    <StatCardHint>
                      {t("operations.paidOrdersCount", { count: data.summary.paid_orders })}
                    </StatCardHint>
                  </StatCard>
                  <StatCard>
                    <StatCardLabel>
                      <Users />
                      {t("operations.paidUsers")}
                    </StatCardLabel>
                    <StatCardValue>
                      {data.summary.paid_users.toLocaleString()}
                      <StatCardUnit>{t("operations.people")}</StatCardUnit>
                    </StatCardValue>
                    <StatCardHint>
                      {t("operations.newUsersCount", { count: data.summary.new_users })}
                    </StatCardHint>
                  </StatCard>
                  <StatCard>
                    <StatCardLabel>
                      <Carrot />
                      {t("operations.chargedCredits")}
                    </StatCardLabel>
                    <StatCardValue>
                      {formatCredits(data.summary.charged_credits)}
                      <StatCardUnit>{t("operations.carrots")}</StatCardUnit>
                    </StatCardValue>
                    <StatCardHint>
                      {t("operations.taskCount", { count: data.summary.task_count })}
                    </StatCardHint>
                  </StatCard>
                  <StatCard>
                    <StatCardLabel>
                      <CircleCheck />
                      {t("operations.successRate")}
                    </StatCardLabel>
                    <StatCardValue>
                      {formatPercent(operationsSuccessRate(data.summary))}
                    </StatCardValue>
                    <StatCardHint>
                      {t("operations.successTaskCount", { count: data.summary.task_succeeded })}
                    </StatCardHint>
                  </StatCard>
                </div>

                <section className={cn(GLASS_PANEL, "p-5")} aria-label={t("operations.trendTitle")}>
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold">{t("operations.trendTitle")}</h2>
                      <p className="text-muted-foreground mt-1 text-xs">
                        {t("operations.trendSubtitle", { days: data.period.days })}
                      </p>
                    </div>
                    <div className="text-muted-foreground flex items-center gap-4 text-xs">
                      <span className="flex items-center gap-1.5">
                        <i className="bg-chart-1 size-2 rounded-full" />
                        {t("operations.revenue")}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <i className="bg-credit size-2 rounded-full" />
                        {t("operations.chargedCredits")}
                      </span>
                    </div>
                  </div>
                  <OperationsChart data={data.daily} />
                </section>

                <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
                  <section
                    className={cn(GLASS_PANEL, "p-5")}
                    aria-label={t("operations.dailyTitle")}
                  >
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <h2 className="text-base font-semibold">{t("operations.dailyTitle")}</h2>
                      <Tag tone="neutral">{data.period.timezone}</Tag>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[620px] text-sm">
                        <thead className="text-muted-foreground text-left text-xs">
                          <tr className="border-b border-chrome-border">
                            <th className="pb-2 font-medium">{t("operations.date")}</th>
                            <th className="pb-2 text-right font-medium">
                              {t("operations.revenue")}
                            </th>
                            <th className="pb-2 text-right font-medium">
                              {t("operations.paidOrders")}
                            </th>
                            <th className="pb-2 text-right font-medium">
                              {t("operations.paidUsers")}
                            </th>
                            <th className="pb-2 text-right font-medium">
                              {t("operations.newUsers")}
                            </th>
                            <th className="pb-2 text-right font-medium">
                              {t("operations.chargedCredits")}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.daily.map((row) => (
                            <tr
                              key={row.date}
                              className="border-b border-chrome-border/60 last:border-0"
                            >
                              <td className="py-2.5 font-medium">{formatDate(row.date)}</td>
                              <td className="py-2.5 text-right tabular-nums">
                                {formatYuan(row.revenue_fen)}
                              </td>
                              <td className="py-2.5 text-right tabular-nums">
                                {row.paid_orders.toLocaleString()}
                              </td>
                              <td className="py-2.5 text-right tabular-nums">
                                {row.paid_users.toLocaleString()}
                              </td>
                              <td className="py-2.5 text-right tabular-nums">
                                {row.new_users.toLocaleString()}
                              </td>
                              <td className="py-2.5 text-right tabular-nums">
                                {formatCredits(row.charged_credits)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section
                    className={cn(GLASS_PANEL, "p-5")}
                    aria-label={t("operations.attentionTitle")}
                  >
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <h2 className="text-base font-semibold">{t("operations.attentionTitle")}</h2>
                      <span className="text-muted-foreground text-xs">
                        {t("operations.currentStatus")}
                      </span>
                    </div>
                    <div className="grid gap-1">
                      <AttentionRow
                        label={t("operations.pendingOrders")}
                        count={data.current.pending_orders}
                        to="/admin/payment?tab=orders&status=pending"
                        tone="warning"
                      />
                      <AttentionRow
                        label={t("operations.abnormalOrders")}
                        count={data.current.abnormal_orders}
                        to="/admin/payment?tab=orders&status=abnormal"
                        tone="danger"
                      />
                      <AttentionRow
                        label={t("operations.createFailedOrders")}
                        count={data.current.create_failed_orders}
                        to="/admin/payment?tab=orders&status=create_failed"
                        tone="danger"
                      />
                      <AttentionRow
                        label={t("operations.failedTasks")}
                        count={data.summary.task_failed}
                        to={`/admin/usage?status=failed&range=${data.period.days}d`}
                        tone="danger"
                      />
                    </div>
                    <div className="border-chrome-border mt-4 grid grid-cols-2 gap-3 border-t pt-4">
                      <div>
                        <div className="text-muted-foreground text-xs">
                          {t("operations.activeUsers")}
                        </div>
                        <div className="mt-1 text-xl font-semibold tabular-nums">
                          {data.current.active_users.toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-muted-foreground text-xs">
                          {t("operations.activeTasks")}
                        </div>
                        <div className="mt-1 text-xl font-semibold tabular-nums">
                          {data.current.active_tasks.toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <Link
                      to="/admin/ai/overview"
                      className="text-primary mt-4 inline-flex items-center gap-1 text-sm font-medium hover:underline"
                    >
                      {t("operations.openAiOverview")} <span aria-hidden>↗</span>
                    </Link>
                  </section>
                </div>
              </div>
            ) : null}
          </main>
        </div>
      </DataPage>
    </MotionConfig>
  );
}
