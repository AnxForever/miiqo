import service from "@/utils/requests/service";

import type { OperationsOverview } from "./type";

const PATH = "/admin/operations/overview";

/**
 * 读取经营概览，收入只包含已经入账的订单，任务消耗只包含正式任务。
 * @param days 统计最近 7 天或 30 天
 * @returns 经营指标、连续日报和当前待处理数量
 */
export const getOperationsOverview = (days: 7 | 30): Promise<OperationsOverview> =>
  service.get<OperationsOverview>(PATH, { days });
