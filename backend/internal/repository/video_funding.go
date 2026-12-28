package repository

import (
	"context"

	"video-canvas/internal/model"
)

// VideoCreditEvent 是计算充值本金所需的最小流水投影，不读取用户信息或支付凭据。
type VideoCreditEvent struct {
	Type      string
	Amount    int
	Principal int
	Ref       string
}

// VideoCreditEvents 在锁定积分账户的事务内读取。仅核销成功、归属和金额都匹配的充值计本金，赠送部分不计。
// 首笔充值之前冻结的任务没有占用本金，之后退款也不增加本金。
func (r *GenerationTaskRepository) VideoCreditEvents(ctx context.Context, userID uint64) ([]VideoCreditEvent, error) {
	var events []VideoCreditEvent
	err := r.db.WithContext(ctx).Raw(`
 SELECT l.type, l.amount,
 CASE WHEN l.type='recharge' AND o.status=? AND o.credited_at IS NOT NULL
       AND o.amount_fen>0 AND o.paid_amount_fen=o.amount_fen AND o.credits=l.amount
      THEN LEAST(o.amount_fen,l.amount) ELSE 0 END AS principal,
 COALESCE('task:' || l.task_id, 'agent:' || l.agent_call_id, 'drama:' || l.drama_job_id,
          'step:' || l.step_trial_id, 'marketing:' || l.marketing_step_run_id,'') AS ref
 FROM credit_ledger l
 LEFT JOIN payment_orders o ON o.id=l.payment_order_id AND o.user_id=l.user_id
 WHERE l.user_id=? AND l.id >= (SELECT MIN(id) FROM credit_ledger WHERE user_id=? AND type='recharge')
 ORDER BY l.id`, model.PayOrderCredited, userID, userID).Scan(&events).Error
	return events, err
}

// PaidVideoChannel 只加载启用且已配置凭证的专用渠道。密钥由执行器在发请求时按渠道读取。
func (r *GenerationTaskRepository) PaidVideoChannel(ctx context.Context) (*model.AIChannel, error) {
	const key = "miiqo-video-paid"
	var ch model.AIChannel
	err := r.db.WithContext(ctx).Where("key = ? AND enabled AND EXISTS (SELECT 1 FROM ai_secrets WHERE name=?)", key, model.ChannelSecretName(key)).First(&ch).Error
	return &ch, translate(err)
}
