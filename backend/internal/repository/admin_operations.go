package repository

import (
	"context"
	"time"

	"gorm.io/gorm"

	"video-canvas/internal/model"
)

// AdminOperationsRepository 是后台经营概览的只读查询，所有金额只取已入账订单。
type AdminOperationsRepository struct {
	db *gorm.DB
}

// NewAdminOperationsRepository 创建经营概览仓储。
func NewAdminOperationsRepository(db *gorm.DB) *AdminOperationsRepository {
	return &AdminOperationsRepository{db: db}
}

// DailyPayments 返回区间内每天已经入账的订单、金额和去重用户数。
func (r *AdminOperationsRepository) DailyPayments(ctx context.Context, tz string, from, to time.Time) ([]model.AdminOperationsDaily, error) {
	var rows []model.AdminOperationsDaily
	err := r.db.WithContext(ctx).Raw(`
		SELECT to_char((credited_at AT TIME ZONE ?)::date, 'YYYY-MM-DD') AS date,
			COALESCE(SUM(paid_amount_fen), 0) AS revenue_fen,
			COUNT(*) AS paid_orders,
			COUNT(DISTINCT user_id) AS paid_users
		FROM payment_orders
		WHERE status = 'credited' AND credited_at >= ? AND credited_at < ?
		GROUP BY 1 ORDER BY 1`, tz, from, to).Scan(&rows).Error
	return rows, err
}

// DailyUsage 返回区间内每天正式生成任务实际扣除的胡萝卜。
func (r *AdminOperationsRepository) DailyUsage(ctx context.Context, tz string, from, to time.Time) ([]model.AdminOperationsDaily, error) {
	var rows []model.AdminOperationsDaily
	err := r.db.WithContext(ctx).Raw(`
		SELECT to_char((created_at AT TIME ZONE ?)::date, 'YYYY-MM-DD') AS date,
			COALESCE(SUM(charged_credits), 0) AS charged_credits
		FROM generation_tasks
		WHERE is_test = FALSE AND created_at >= ? AND created_at < ?
		GROUP BY 1 ORDER BY 1`, tz, from, to).Scan(&rows).Error
	return rows, err
}

// DailySignups 返回区间内每天的新注册用户数。
func (r *AdminOperationsRepository) DailySignups(ctx context.Context, tz string, from, to time.Time) ([]model.AdminOperationsDaily, error) {
	var rows []model.AdminOperationsDaily
	err := r.db.WithContext(ctx).Raw(`
		SELECT to_char((created_at AT TIME ZONE ?)::date, 'YYYY-MM-DD') AS date,
			COUNT(*) AS new_users
		FROM users
		WHERE created_at >= ? AND created_at < ?
		GROUP BY 1 ORDER BY 1`, tz, from, to).Scan(&rows).Error
	return rows, err
}

// Summary 返回区间内已入账收入、用户增长和正式任务消耗，所有子查询使用同一时间窗口。
func (r *AdminOperationsRepository) Summary(ctx context.Context, from, to time.Time) (*model.AdminOperationsSummary, error) {
	var row model.AdminOperationsSummary
	err := r.db.WithContext(ctx).Raw(`
		SELECT
			(SELECT COALESCE(SUM(paid_amount_fen), 0)
			 FROM payment_orders
			 WHERE status = 'credited' AND credited_at >= ? AND credited_at < ?) AS revenue_fen,
			(SELECT COUNT(*)
			 FROM payment_orders
			 WHERE status = 'credited' AND credited_at >= ? AND credited_at < ?) AS paid_orders,
			(SELECT COUNT(DISTINCT user_id)
			 FROM payment_orders
			 WHERE status = 'credited' AND credited_at >= ? AND credited_at < ?) AS paid_users,
			(SELECT COUNT(*) FROM users WHERE created_at >= ? AND created_at < ?) AS new_users,
			(SELECT COALESCE(SUM(charged_credits), 0)
			 FROM generation_tasks
			 WHERE is_test = FALSE AND created_at >= ? AND created_at < ?) AS charged_credits,
			(SELECT COUNT(*)
			 FROM generation_tasks
			 WHERE is_test = FALSE AND created_at >= ? AND created_at < ?) AS task_count,
			(SELECT COUNT(*)
			 FROM generation_tasks
			 WHERE is_test = FALSE AND status = 'succeeded' AND created_at >= ? AND created_at < ?) AS task_succeeded,
			(SELECT COUNT(*)
			 FROM generation_tasks
			 WHERE is_test = FALSE AND status IN ('failed', 'expired') AND created_at >= ? AND created_at < ?) AS task_failed`,
		from, to, from, to, from, to, from, to, from, to, from, to, from, to, from, to,
	).Scan(&row).Error
	return &row, err
}

// Current 返回当前用户、任务和支付订单的运营状态，不受日报时间范围影响。
func (r *AdminOperationsRepository) Current(ctx context.Context) (*model.AdminOperationsCurrent, error) {
	var row model.AdminOperationsCurrent
	err := r.db.WithContext(ctx).Raw(`
		SELECT
			(SELECT COUNT(*) FROM users) AS total_users,
			(SELECT COUNT(*) FROM users WHERE status = 'active') AS active_users,
			(SELECT COUNT(*) FROM generation_tasks
			 WHERE status IN ('pending', 'queued', 'running', 'finalizing')) AS active_tasks,
			(SELECT COUNT(*) FROM payment_orders
			 WHERE status IN ('creating', 'pending')) AS pending_orders,
			(SELECT COUNT(*) FROM payment_orders WHERE status = 'abnormal') AS abnormal_orders,
			(SELECT COUNT(*) FROM payment_orders WHERE status = 'create_failed') AS create_failed_orders`).Scan(&row).Error
	return &row, err
}
