package repository_test

import (
	"errors"
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/configbody"
	. "video-canvas/internal/repository"
)

// 两个执行者同时核价，或管理员刚保存模型，都不能留下部分更新或错误的成功报告。
func TestRelayPriceTransaction(t *testing.T) {
	db := isolatedDB(t, &model.AIConfigRevision{}, &model.AIModel{}, &model.SystemSetting{}, &model.AIAuditLog{})
	r := NewAIConfigRepository(db)
	ctx := t.Context()
	const old = `{"pricing":{"per_second":4}}`
	const next = `{"pricing":{"per_second":6}}`
	a := aicRepoSaveModel(t, r, "video-a", old)
	b := aicRepoSaveModel(t, r, "video-b", old)
	change := func(rev *model.AIConfigRevision) SaveModelInput {
		return SaveModelInput{
			Pointer:    ConfigPointer{Target: model.ConfigTargetModel, Key: rev.TargetKey, Kind: "video"},
			BaseSHA256: configbody.ModelSHA256(rev.BodyJSON, false), Body: []byte(next),
			Audit: &model.AIAuditLog{ActorID: 7, TargetType: "model", TargetKey: rev.TargetKey, Action: model.AuditModelUpdate, DetailJSON: model.JSONText(`{"source":"relay"}`)},
		}
	}
	check := func(wantPrice, wantReport string, wantCount int64) {
		t.Helper()
		report, err := r.LastRelaySync(ctx)
		if err != nil || report != wantReport {
			t.Fatal(report, err)
		}
		current, err := r.GetModelConfig(ctx, "video-a")
		if err != nil || !jsonEqual(current.BodyJSON, wantPrice) {
			t.Fatal(current, err)
		}
		var n int64
		if err := db.Model(&model.AIAuditLog{}).Count(&n).Error; err != nil || n != wantCount {
			t.Fatal(n, err)
		}
	}
	stale := change(b)
	stale.BaseSHA256 = "outdated"
	err := r.ApplyRelayPrices(ctx, "", "bad", 7, []SaveModelInput{change(a), stale})
	if !errors.Is(err, ErrRevisionConflict) {
		t.Fatal(err)
	}
	check(old, "", 0)
	if err := r.ApplyRelayPrices(ctx, "", "first", 7, []SaveModelInput{change(a), change(b)}); err != nil {
		t.Fatal(err)
	}
	check(next, "first", 2)
	if err := r.ApplyRelayPrices(ctx, "", "late", 0, nil); !errors.Is(err, ErrRevisionConflict) {
		t.Fatal(err)
	}
	check(next, "first", 2)
	if err := r.ApplyRelayPrices(ctx, "first", "second", 0, nil); err != nil {
		t.Fatal(err)
	}
	check(next, "second", 2)
}
