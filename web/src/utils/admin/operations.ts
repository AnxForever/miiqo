import type { OperationsDaily, OperationsSummary } from "@/api/admin/operations/type";

/** 经营概览的可选时间档位 */
export type OperationsDays = 7 | 30;

/**
 * 计算已经结束的正式任务成功率，进行中、取消的任务不进入分母。
 * @param summary 经营概览的累计任务数据
 * @returns 百分比数值；没有任务时返回 null
 */
export function operationsSuccessRate(summary: OperationsSummary): number | null {
  const completed = summary.task_succeeded + summary.task_failed;
  if (completed <= 0) return null;
  return (summary.task_succeeded / completed) * 100;
}

/**
 * 将日报转换成下载用的 UTF-8 CSV 文本。
 * @param rows 连续日报
 * @param labels 表头文案，避免导出文件依赖界面语言
 * @returns 带 BOM 的 CSV 文本，便于表格软件识别中文
 */
export function operationsCsv(
  rows: readonly OperationsDaily[],
  labels: readonly [string, string, string, string, string, string],
): string {
  const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const lines = [labels.map(escape).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.date,
        row.revenue_fen,
        row.paid_orders,
        row.paid_users,
        row.new_users,
        row.charged_credits,
      ]
        .map(escape)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
