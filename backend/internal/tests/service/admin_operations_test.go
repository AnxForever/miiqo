package service_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"video-canvas/internal/model"
	. "video-canvas/internal/service"
)

// operationsRepo 是经营概览服务的内存替身，保留每个调用的原始参数便于验证时间窗口。
type operationsRepo struct {
	payments []model.AdminOperationsDaily
	usage    []model.AdminOperationsDaily
	signups  []model.AdminOperationsDaily
	summary  *model.AdminOperationsSummary
	current  *model.AdminOperationsCurrent
	err      error
	from     time.Time
	to       time.Time
}

func (r *operationsRepo) DailyPayments(_ context.Context, _ string, from, to time.Time) ([]model.AdminOperationsDaily, error) {
	r.from, r.to = from, to
	return r.payments, r.err
}

func (r *operationsRepo) DailyUsage(_ context.Context, _ string, _, _ time.Time) ([]model.AdminOperationsDaily, error) {
	return r.usage, r.err
}

func (r *operationsRepo) DailySignups(_ context.Context, _ string, _, _ time.Time) ([]model.AdminOperationsDaily, error) {
	return r.signups, r.err
}

func (r *operationsRepo) Summary(context.Context, time.Time, time.Time) (*model.AdminOperationsSummary, error) {
	return r.summary, r.err
}

func (r *operationsRepo) Current(context.Context) (*model.AdminOperationsCurrent, error) {
	return r.current, r.err
}

func newOperationsService(repo *operationsRepo) *AdminOperationsService {
	svc := NewAdminOperationsService(repo)
	loc, _ := time.LoadLocation("Asia/Shanghai")
	svc.Now = func() time.Time { return time.Date(2026, 12, 27, 15, 0, 0, 0, loc) }
	return svc
}

func TestAdminOperationsService_OverviewRejectsUnsupportedDays(t *testing.T) {
	repo := &operationsRepo{}
	svc := newOperationsService(repo)
	for _, days := range []int{0, 1, 14, 31, -7} {
		if _, err := svc.Overview(context.Background(), days); err == nil {
			t.Fatalf("days=%d 应该返回参数错误", days)
		}
	}
}

func TestAdminOperationsService_OverviewMergesAndFillsDailyData(t *testing.T) {
	repo := &operationsRepo{
		payments: []model.AdminOperationsDaily{{Date: "2026-12-26", RevenueFen: 1299, PaidOrders: 2, PaidUsers: 2}},
		usage:    []model.AdminOperationsDaily{{Date: "2026-12-27", ChargedCredits: 340}},
		signups:  []model.AdminOperationsDaily{{Date: "2026-12-26", NewUsers: 3}},
		summary:  &model.AdminOperationsSummary{RevenueFen: 1299, PaidOrders: 2, PaidUsers: 2, NewUsers: 3, ChargedCredits: 340},
		current:  &model.AdminOperationsCurrent{TotalUsers: 8, ActiveUsers: 7, PendingOrders: 1},
	}
	got, err := newOperationsService(repo).Overview(context.Background(), 7)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Daily) != 7 || got.Daily[0].Date != "2026-12-21" || got.Daily[5].RevenueFen != 1299 || got.Daily[6].ChargedCredits != 340 {
		t.Fatalf("日报没有按区间补齐或合并：%+v", got.Daily)
	}
	if got.Period.Timezone != "Asia/Shanghai" || got.Summary.RevenueFen != 1299 || got.Current.ActiveUsers != 7 {
		t.Fatalf("汇总口径不对：%+v", got)
	}
	if !repo.from.Equal(time.Date(2026, 12, 21, 0, 0, 0, 0, repo.from.Location())) || !repo.to.Equal(time.Date(2026, 12, 28, 0, 0, 0, 0, repo.to.Location())) {
		t.Fatalf("时间窗口不对：from=%v to=%v", repo.from, repo.to)
	}
}

func TestAdminOperationsService_OverviewPropagatesRepositoryError(t *testing.T) {
	boom := errors.New("database unavailable")
	_, err := newOperationsService(&operationsRepo{err: boom}).Overview(context.Background(), 7)
	if !errors.Is(err, boom) {
		t.Fatalf("仓储错误应该向上传递：%v", err)
	}
}
