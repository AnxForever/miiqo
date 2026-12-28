import { describe, expect, test } from "bun:test";

import { operationsCsv, operationsSuccessRate } from "@/utils/admin/operations";

describe("经营概览纯逻辑", () => {
  test("成功率只把已结束的成功和失败任务放进分母", () => {
    expect(
      operationsSuccessRate({
        revenue_fen: 0,
        paid_orders: 0,
        paid_users: 0,
        new_users: 0,
        charged_credits: 0,
        task_count: 10,
        task_succeeded: 8,
        task_failed: 2,
      }),
    ).toBe(80);
    expect(
      operationsSuccessRate({
        revenue_fen: 0,
        paid_orders: 0,
        paid_users: 0,
        new_users: 0,
        charged_credits: 0,
        task_count: 4,
        task_succeeded: 0,
        task_failed: 0,
      }),
    ).toBeNull();
  });

  test("日报 CSV 带 BOM、表头和引号转义", () => {
    const csv = operationsCsv(
      [
        {
          date: "2026-12-27",
          revenue_fen: 199,
          paid_orders: 1,
          paid_users: 1,
          new_users: 2,
          charged_credits: 300,
        },
      ],
      ["日期", "收入", "订单", '用户"数', "新增", "消耗"],
    );
    expect(csv).toBe(
      '\uFEFF"日期","收入","订单","用户""数","新增","消耗"\r\n"2026-12-27","199","1","1","2","300"\r\n',
    );
  });
});
