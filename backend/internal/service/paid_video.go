package service

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/provider"
	"video-canvas/internal/repository"
)

// 仅米可的生成事务使用这两项查询，结算仍沿用现有积分账本。
type videoFundingTx interface {
	VideoCreditEvents(context.Context, uint64) ([]repository.VideoCreditEvent, error)
	PaidVideoChannel(context.Context) (*model.AIChannel, error)
}

// paidAvailable 充值本金优先占用。冻结时记录每笔占用，结算先消耗本金，退回未用的原始部分。
// 同一笔退款不能把初始赠送、充值赠送或管理员加分变成本金。
func paidAvailable(events []repository.VideoCreditEvent) int {
	type hold struct{ total, paid int }
	held := map[string]hold{}
	available := 0
	for _, e := range events {
		switch e.Type {
		case model.LedgerRecharge:
			available += max(0, min(e.Principal, e.Amount))
		case model.LedgerAdminAdjust:
			available = max(0, available+min(0, e.Amount))
		case model.LedgerFreeze:
			amount := max(0, e.Amount)
			paid := min(amount, available)
			available -= paid
			if e.Ref != "" {
				held[e.Ref] = hold{amount, paid}
			}
		case model.LedgerSettle, model.LedgerRefund:
			h, ok := held[e.Ref]
			if !ok {
				continue
			}
			amount := min(h.total, max(0, e.Amount))
			h.total -= amount
			if e.Type == model.LedgerSettle {
				h.paid = max(0, h.paid-amount)
			} else {
				available += max(0, h.paid-h.total)
				h.paid = min(h.paid, h.total)
			}
			if h.total == 0 {
				delete(held, e.Ref)
			} else {
				held[e.Ref] = h
			}
		}
	}
	return available
}

// routeMuseVideo 在账户行锁与二次幂等检查之后、插入和冻结之前选路。只改当前任务快照，轮询、下载不会换渠道。
func (s *GenerationTaskService) routeMuseVideo(ctx context.Context, tx repository.GenerationTaskTx, task *model.GenerationTask) error {
	if !s.paidMuseVideo || task.IsTest || task.Kind != model.KindVideo || task.ModelKey != "muse-video" {
		return nil
	}
	var snap provider.Snapshot
	if err := json.Unmarshal(task.ConfigSnapshot, &snap); err != nil {
		return err
	}
	if snap.Channel.Key != "muse" || strings.TrimSuffix(snap.Channel.BaseURL, "/") != "https://muse.example.com" || snap.Model.UpstreamModel != "muse-video-2.0" || snap.Channel.PluginKey != "muse-video" {
		// 未经明确授权的渠道变更不能把免费任务送往付费上游。
		return errcode.ErrModelUnavailable
	}
	funding, ok := tx.(videoFundingTx)
	if !ok || task.Credits <= 0 {
		return nil
	}
	events, err := funding.VideoCreditEvents(ctx, task.UserID)
	if err != nil {
		return err
	}
	if paidAvailable(events) < task.Credits {
		return nil
	}
	ch, err := funding.PaidVideoChannel(ctx)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if !ch.Enabled || ch.Key != "miiqo-video-paid" || strings.TrimSuffix(ch.BaseURL, "/") != "https://video.example.com" {
		return nil
	}
	// 不在渠道间复制自有号池的请求头或协议凭据。
	paid := provider.ChannelSnapshot{Key: ch.Key, BaseURL: "https://video.example.com", PluginKey: snap.Channel.PluginKey, PluginVersionID: snap.Channel.PluginVersionID}
	if len(ch.RateLimitJSON) > 0 {
		if err := json.Unmarshal(ch.RateLimitJSON, &paid.RateLimit); err != nil {
			return err
		}
	}
	snap.Channel = paid
	data, err := json.Marshal(snap)
	if err != nil {
		return err
	}
	task.Provider = paid.Key
	task.ConfigSnapshot = data
	return nil
}
