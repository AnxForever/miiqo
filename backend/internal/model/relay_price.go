package model

import "time"

// RelayRate 是已按中转站分组和币种换算的单价。只有 quoted 可用于更新。
type RelayRate struct {
	Source string
	Status string
	Amount int
}

// RelayPriceItem 记录本次核对的公开字段；手工管理的 Token 模型单价按百万 Token 展示。
type RelayPriceItem struct {
	Key     string `json:"key"`
	Label   string `json:"label"`
	Billing string `json:"billing"`
	Source  string `json:"source"`
	Before  int    `json:"before"`
	Amount  int    `json:"amount"`
	Input   int    `json:"input,omitempty"`
	Output  int    `json:"output,omitempty"`
	Status  string `json:"status"`
}

// RelayPriceReport 是最后一次完成的同步快照。CheckedAt 为空表示尚未检查。
type RelayPriceReport struct {
	Enabled         bool             `json:"enabled"`
	IntervalMinutes int              `json:"interval_minutes"`
	CheckedAt       *time.Time       `json:"checked_at"`
	Trigger         string           `json:"trigger"`
	Items           []RelayPriceItem `json:"items"`
}
