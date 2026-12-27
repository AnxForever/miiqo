/** 经营概览的时间区间 */
export interface OperationsPeriod {
  /** 统计天数，7 或 30 */
  days: number;
  /** 区间起点，RFC3339 */
  from: string;
  /** 区间终点，RFC3339，不包含 */
  to: string;
  /** 分日使用的 IANA 时区 */
  timezone: string;
}

/** 经营概览的一天 */
export interface OperationsDaily {
  /** 上海时间的 YYYY-MM-DD */
  date: string;
  /** 已入账金额，单位分 */
  revenue_fen: number;
  /** 已入账订单数 */
  paid_orders: number;
  /** 当天完成入账的去重用户数 */
  paid_users: number;
  /** 当天注册用户数 */
  new_users: number;
  /** 正式任务实际扣除的胡萝卜 */
  charged_credits: number;
}

/** 统计区间内的经营累计指标 */
export interface OperationsSummary {
  /** 已入账金额，单位分 */
  revenue_fen: number;
  /** 已入账订单数 */
  paid_orders: number;
  /** 完成过入账的去重用户数 */
  paid_users: number;
  /** 新注册用户数 */
  new_users: number;
  /** 正式任务实际扣除的胡萝卜 */
  charged_credits: number;
  /** 正式生成任务数 */
  task_count: number;
  /** 成功任务数 */
  task_succeeded: number;
  /** 失败或超时任务数 */
  task_failed: number;
}

/** 当前运营状态与待处理数量 */
export interface OperationsCurrent {
  /** 用户总数 */
  total_users: number;
  /** 未停用用户数 */
  active_users: number;
  /** 进行中的生成任务数 */
  active_tasks: number;
  /** creating 或 pending 订单数 */
  pending_orders: number;
  /** 异常订单数 */
  abnormal_orders: number;
  /** 下单失败订单数 */
  create_failed_orders: number;
}

/** 经营概览响应 */
export interface OperationsOverview {
  /** 统计区间 */
  period: OperationsPeriod;
  /** 区间累计指标 */
  summary: OperationsSummary;
  /** 当前状态与待处理数量 */
  current: OperationsCurrent;
  /** 连续的每日数据，包含没有数据的日期 */
  daily: OperationsDaily[];
}
