package handler_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	. "video-canvas/internal/handler"
	"video-canvas/internal/middleware"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/utils"
	"video-canvas/internal/router"
	"video-canvas/internal/service"
)

const operationsJWTSecret = "operations-handler-test-secret"

type operationsTestRepo struct{}

func (operationsTestRepo) DailyPayments(context.Context, string, time.Time, time.Time) ([]model.AdminOperationsDaily, error) {
	return []model.AdminOperationsDaily{{Date: "2026-12-27", RevenueFen: 100}}, nil
}
func (operationsTestRepo) DailyUsage(context.Context, string, time.Time, time.Time) ([]model.AdminOperationsDaily, error) {
	return nil, nil
}
func (operationsTestRepo) DailySignups(context.Context, string, time.Time, time.Time) ([]model.AdminOperationsDaily, error) {
	return nil, nil
}
func (operationsTestRepo) Summary(context.Context, time.Time, time.Time) (*model.AdminOperationsSummary, error) {
	return &model.AdminOperationsSummary{RevenueFen: 100}, nil
}
func (operationsTestRepo) Current(context.Context) (*model.AdminOperationsCurrent, error) {
	return &model.AdminOperationsCurrent{ActiveUsers: 1}, nil
}

func newOperationsHandlerEngine(t *testing.T) (*gin.Engine, string) {
	t.Helper()
	lookup := func(_ context.Context, id uint64) (string, error) {
		if id == 1 {
			return model.RoleAdmin, nil
		}
		return model.RoleUser, nil
	}
	active := func(context.Context, uint64) (*middleware.UserState, error) {
		return &middleware.UserState{Status: model.UserStatusActive}, nil
	}
	token, _, err := utils.GenerateToken(1, "ops", 0, operationsJWTSecret, "test", 1)
	if err != nil {
		t.Fatal(err)
	}
	svc := service.NewAdminOperationsService(operationsTestRepo{})
	engine := router.New(gin.TestMode, operationsJWTSecret, router.Handlers{
		AdminOperations: NewAdminOperationsHandler(svc),
		AdminRole:       lookup,
		UserState:       active,
	})
	return engine, token
}

func TestAdminOperationsHandler_Overview(t *testing.T) {
	engine, token := newOperationsHandlerEngine(t)
	req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/operations/overview?days=7", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	record := httptest.NewRecorder()
	engine.ServeHTTP(record, req)
	if record.Code != http.StatusOK {
		t.Fatalf("期望 200，得到 %d：%s", record.Code, record.Body.String())
	}
	var body struct {
		Code int                           `json:"code"`
		Data model.AdminOperationsOverview `json:"data"`
	}
	if err := json.Unmarshal(record.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.Code != 0 || body.Data.Period.Days != 7 || len(body.Data.Daily) != 7 || body.Data.Summary.RevenueFen != 100 {
		t.Fatalf("经营概览响应不对：%s", record.Body.String())
	}
}

func TestAdminOperationsHandler_OverviewValidatesDaysAndRole(t *testing.T) {
	engine, token := newOperationsHandlerEngine(t)
	for _, query := range []string{"?days=14", "?days=bad"} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/operations/overview"+query, nil)
		req.Header.Set("Authorization", "Bearer "+token)
		record := httptest.NewRecorder()
		engine.ServeHTTP(record, req)
		var body struct {
			Code int `json:"code"`
		}
		_ = json.Unmarshal(record.Body.Bytes(), &body)
		if record.Code != http.StatusBadRequest || body.Code != errcode.ErrInvalidParams.Code {
			t.Fatalf("query=%s 的参数错误响应不对：%d %s", query, record.Code, record.Body.String())
		}
	}
	unauthorized := httptest.NewRecorder()
	engine.ServeHTTP(unauthorized, httptest.NewRequest(http.MethodGet, "/api/v1/admin/operations/overview", nil))
	if unauthorized.Code != http.StatusUnauthorized {
		t.Fatalf("未登录应为 401，得到 %d", unauthorized.Code)
	}
}
