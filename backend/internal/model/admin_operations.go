package model

import "time"

// AdminOperationsReq 是经营概览的查询参数。
type AdminOperationsReq struct {
	Days int `form:"days" binding:"omitempty,oneof=7 30" label:"统计天数"` // 统计最近 7 天或 30 天
}

// AdminOperationsPeriod 是经营概览的统计区间。
type AdminOperationsPeriod struct {
	Days     int       `json:"days"`     // 统计天数
	From     time.Time `json:"from"`     // 区间起点，包含
	To       time.Time `json:"to"`       // 区间终点，不包含
	Timezone string    `json:"timezone"` // 分日使用的 IANA 时区
}

// AdminOperationsDaily 是经营概览按自然日聚合的一行。
type AdminOperationsDaily struct {
	Date           string `json:"date"`            // 上海时间的 YYYY-MM-DD
	RevenueFen     int64  `json:"revenue_fen"`     // 已入账金额，单位分
	PaidOrders     int64  `json:"paid_orders"`     // 已入账订单数
	PaidUsers      int64  `json:"paid_users"`      // 当天完成入账的去重用户数
	NewUsers       int64  `json:"new_users"`       // 当天注册用户数
	ChargedCredits int64  `json:"charged_credits"` // 正式任务实际扣除的胡萝卜
}

// AdminOperationsSummary 是经营概览区间内的累计指标。
type AdminOperationsSummary struct {
	RevenueFen     int64 `json:"revenue_fen"`     // 已入账金额，单位分
	PaidOrders     int64 `json:"paid_orders"`     // 已入账订单数
	PaidUsers      int64 `json:"paid_users"`      // 完成过入账的去重用户数
	NewUsers       int64 `json:"new_users"`       // 新注册用户数
	ChargedCredits int64 `json:"charged_credits"` // 正式任务实际扣除的胡萝卜
	TaskCount      int64 `json:"task_count"`      // 正式生成任务数
	TaskSucceeded  int64 `json:"task_succeeded"`  // 成功任务数
	TaskFailed     int64 `json:"task_failed"`     // 失败或超时任务数
}

// AdminOperationsCurrent 是需要运营人员立即处理的当前状态。
type AdminOperationsCurrent struct {
	TotalUsers         int64 `json:"total_users"`          // 用户总数
	ActiveUsers        int64 `json:"active_users"`         // 未停用用户数
	ActiveTasks        int64 `json:"active_tasks"`         // 进行中的生成任务数
	PendingOrders      int64 `json:"pending_orders"`       // creating 或 pending 订单数
	AbnormalOrders     int64 `json:"abnormal_orders"`      // 异常订单数
	CreateFailedOrders int64 `json:"create_failed_orders"` // 下单失败订单数
}

// AdminOperationsOverview 是后台经营首页的完整响应。
type AdminOperationsOverview struct {
	Period  AdminOperationsPeriod  `json:"period"`  // 统计区间
	Summary AdminOperationsSummary `json:"summary"` // 区间累计指标
	Current AdminOperationsCurrent `json:"current"` // 当前状态与待处理数量
	Daily   []AdminOperationsDaily `json:"daily"`   // 连续的每日数据，包含没有数据的日期
}
