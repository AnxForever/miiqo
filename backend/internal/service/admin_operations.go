package service

import (
	"context"
	"time"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
)

// AdminOperationsRepo 是经营概览的只读数据依赖，由 repository.AdminOperationsRepository 实现。
type AdminOperationsRepo interface {
	// DailyPayments 返回每天已入账的收入、订单数和去重用户数。
	DailyPayments(ctx context.Context, tz string, from, to time.Time) ([]model.AdminOperationsDaily, error)
	// DailyUsage 返回每天正式任务的胡萝卜消耗。
	DailyUsage(ctx context.Context, tz string, from, to time.Time) ([]model.AdminOperationsDaily, error)
	// DailySignups 返回每天的新注册用户数。
	DailySignups(ctx context.Context, tz string, from, to time.Time) ([]model.AdminOperationsDaily, error)
	// Summary 返回区间累计指标。
	Summary(ctx context.Context, from, to time.Time) (*model.AdminOperationsSummary, error)
	// Current 返回当前状态和待处理数量。
	Current(ctx context.Context) (*model.AdminOperationsCurrent, error)
}

// AdminOperationsService 负责后台经营首页的时间窗口和多来源聚合。
type AdminOperationsService struct {
	repo AdminOperationsRepo
	// Now 返回当前时间，测试可以注入固定时钟。
	Now func() time.Time
}

// NewAdminOperationsService 创建经营概览服务。
func NewAdminOperationsService(repo AdminOperationsRepo) *AdminOperationsService {
	return &AdminOperationsService{repo: repo, Now: time.Now}
}

// Overview 返回最近 7 天或 30 天的经营指标，按上海时间补齐没有数据的日期。
func (s *AdminOperationsService) Overview(ctx context.Context, days int) (*model.AdminOperationsOverview, error) {
	// 1. 只接受页面提供的两个时间档位，避免任意范围聚合影响运营库。
	if days != 7 && days != 30 {
		return nil, errcode.ErrInvalidParams.WithMsg("经营概览统计天数只能是 7 或 30")
	}

	// 2. 用上海自然日计算窗口，和用户侧活动统计及支付日报保持同一时区。
	loc := activityLocation("")
	today := dateOf(s.Now(), loc)
	from := today.AddDate(0, 0, -(days - 1))
	to := today.AddDate(0, 0, 1)

	// 3. 各数据源分别查询，支付只看已入账，任务只看正式生成，避免把下单和试跑算进经营数据。
	payments, err := s.repo.DailyPayments(ctx, loc.String(), from, to)
	if err != nil {
		return nil, err
	}
	usage, err := s.repo.DailyUsage(ctx, loc.String(), from, to)
	if err != nil {
		return nil, err
	}
	signups, err := s.repo.DailySignups(ctx, loc.String(), from, to)
	if err != nil {
		return nil, err
	}
	summary, err := s.repo.Summary(ctx, from, to)
	if err != nil {
		return nil, err
	}
	current, err := s.repo.Current(ctx)
	if err != nil {
		return nil, err
	}

	return &model.AdminOperationsOverview{
		Period:  model.AdminOperationsPeriod{Days: days, From: from, To: to, Timezone: loc.String()},
		Summary: *summary,
		Current: *current,
		Daily:   mergeOperationsDaily(from, days, payments, usage, signups),
	}, nil
}

// mergeOperationsDaily 合并三个聚合查询，并补出区间内没有数据的日期。
func mergeOperationsDaily(from time.Time, days int, groups ...[]model.AdminOperationsDaily) []model.AdminOperationsDaily {
	byDate := make(map[string]model.AdminOperationsDaily, days)
	for _, group := range groups {
		for _, row := range group {
			merged := byDate[row.Date]
			merged.Date = row.Date
			merged.RevenueFen += row.RevenueFen
			merged.PaidOrders += row.PaidOrders
			merged.PaidUsers += row.PaidUsers
			merged.NewUsers += row.NewUsers
			merged.ChargedCredits += row.ChargedCredits
			byDate[row.Date] = merged
		}
	}
	out := make([]model.AdminOperationsDaily, 0, days)
	for i := 0; i < days; i++ {
		date := from.AddDate(0, 0, i).Format(activityDateLayout)
		row := byDate[date]
		row.Date = date
		out = append(out, row)
	}
	return out
}
