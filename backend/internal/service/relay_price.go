package service

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"time"

	"go.uber.org/zap"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/logger"
	"video-canvas/internal/repository"
)

const relayInterval = 5 * time.Minute

// RelayPriceStore 在一个事务中保存模型、审计和上次同步报告。
type RelayPriceStore interface {
	LastRelaySync(context.Context) (string, error)
	ApplyRelayPrices(context.Context, string, string, uint64, []repository.SaveModelInput) error
}

// RelayPriceFeed 按上游型号提供已换算的中转站报价。
type RelayPriceFeed interface {
	Fetch(context.Context) map[string]model.RelayRate
}

// RelayPriceService 为定时任务和后台按钮提供同一条同步路径。
type RelayPriceService struct {
	mu    sync.Mutex
	ai    *AIConfigService
	store RelayPriceStore
	feed  RelayPriceFeed
}

// NewRelayPriceService 创建米可中转站价格同步服务。
func NewRelayPriceService(ai *AIConfigService, store RelayPriceStore, feed RelayPriceFeed) *RelayPriceService {
	return &RelayPriceService{ai: ai, store: store, feed: feed}
}

// Status 只读已提交的报告，不因管理员打开页面触发外部请求。
func (s *RelayPriceService) Status(ctx context.Context) (model.RelayPriceReport, error) {
	report := model.RelayPriceReport{Items: []model.RelayPriceItem{}}
	if s == nil {
		return report, nil
	}
	data, err := s.store.LastRelaySync(ctx)
	if err != nil {
		return report, err
	}
	if data != "" {
		if err := json.Unmarshal([]byte(data), &report); err != nil {
			return report, err
		}
	}
	report.Enabled = true
	report.IntervalMinutes = int(relayInterval / time.Minute)
	return report, nil
}

// Sync 先读取配置快照再查询两站。只提交通过验证的差异，成功后一次刷新模型清单。
func (s *RelayPriceService) Sync(ctx context.Context, actor uint64) (model.RelayPriceReport, error) {
	var empty model.RelayPriceReport
	if s == nil {
		return empty, errcode.ErrForbidden
	}
	if !s.mu.TryLock() {
		return empty, errcode.ErrTooManyReqs
	}
	defer s.mu.Unlock()
	previous, err := s.store.LastRelaySync(ctx)
	if err != nil {
		return empty, err
	}
	rows, err := s.ai.repo.LoadModels(ctx)
	if err != nil {
		return empty, err
	}
	rates := s.feed.Fetch(ctx)
	report := model.RelayPriceReport{Enabled: true, IntervalMinutes: int(relayInterval / time.Minute), Trigger: "auto", Items: []model.RelayPriceItem{}}
	if actor != 0 {
		report.Trigger = "manual"
	}
	var changes []repository.SaveModelInput
	for _, row := range rows {
		if !row.Enabled {
			continue
		}
		item, change := s.compare(ctx, row, rates, actor)
		report.Items = append(report.Items, item)
		if change != nil {
			changes = append(changes, *change)
		}
	}
	checked := time.Now().UTC()
	report.CheckedAt = &checked
	raw, err := json.Marshal(report)
	if err != nil {
		return empty, err
	}
	err = s.store.ApplyRelayPrices(ctx, previous, string(raw), actor, changes)
	if errors.Is(err, repository.ErrRevisionConflict) {
		return empty, errcode.ErrTooManyReqs
	}
	if err != nil {
		return empty, err
	}
	if len(changes) > 0 {
		s.ai.notifyChanged(ctx, "relay_price_sync")
	}
	return report, nil
}

// Run 启动时立即核对，后续按固定间隔执行。一次失败不会终止下一轮。
func (s *RelayPriceService) Run(ctx context.Context) {
	if s == nil {
		return
	}
	ticker := time.NewTicker(relayInterval)
	defer ticker.Stop()
	for ctx.Err() == nil {
		if _, err := s.Sync(ctx, 0); err != nil && ctx.Err() == nil {
			logger.Warn("中转站价格同步未完成", zap.Error(err))
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
