package service_test

import (
	"context"
	"encoding/json"
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/provider"
	"video-canvas/internal/repository"
	. "video-canvas/internal/service"
)

type paidVideoTestRepo struct {
	*fakeTaskRepo
	events  []repository.VideoCreditEvent
	enabled bool
}

func (f *paidVideoTestRepo) WithTx(ctx context.Context, fn func(repository.GenerationTaskTx) error) error {
	return f.fakeTaskRepo.WithTx(ctx, func(repository.GenerationTaskTx) error { return fn(f) })
}
func (f *paidVideoTestRepo) VideoCreditEvents(context.Context, uint64) ([]repository.VideoCreditEvent, error) {
	rows := append([]repository.VideoCreditEvent{}, f.events...)
	for _, e := range f.ledger {
		if e.Type == model.LedgerFreeze {
			rows = append(rows, repository.VideoCreditEvent{Type: e.Type, Amount: e.Amount, Ref: "latest"})
		}
	}
	return rows, nil
}
func (f *paidVideoTestRepo) PaidVideoChannel(context.Context) (*model.AIChannel, error) {
	if !f.enabled {
		return nil, repository.ErrNotFound
	}
	return &model.AIChannel{Key: "miiqo-video-paid", BaseURL: "https://video.example.com", Enabled: true}, nil
}
func TestPaidVideoRoute(t *testing.T) {
	type event = repository.VideoCreditEvent
	pay := event{Type: "recharge", Principal: 10, Amount: 50}
	frozen := event{Type: "freeze", Amount: 10, Ref: "task:1"}
	for _, tc := range []struct {
		name             string
		events           []event
		channelOff, paid bool
	}{
		{"gift", []event{{Type: "initial", Amount: 50}, {Type: "admin_adjust", Amount: 50}}, false, false},
		{"principal", []event{pay}, false, true},
		{"not credited", []event{{Type: "recharge", Amount: 100}}, false, false},
		{"mixed", []event{{Type: "recharge", Principal: 9, Amount: 500}}, false, false},
		{"channel off", []event{pay}, true, false},
		{"already frozen", []event{pay, frozen}, false, false},
		{"refund", []event{pay, frozen, {Type: "refund", Amount: 10, Ref: "task:1"}}, false, true},
		{"other refund", []event{pay, frozen, {Type: "refund", Amount: 10, Ref: "task:2"}}, false, false},
		{"settled", []event{pay, frozen, {Type: "settle", Amount: 7, Ref: "task:1"}, {Type: "refund", Amount: 3, Ref: "task:1"}}, false, false},
		{"admin decrease", []event{pay, {Type: "admin_adjust", Amount: -2}}, false, false},
		{"late payment", []event{frozen, pay, {Type: "settle", Ref: "task:1", Amount: 10}}, false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			env := newTaskSvcEnv(defaultTaskLimits())
			repo := &paidVideoTestRepo{env.repo, tc.events, !tc.channelOff}
			snap := env.registry.snap
			snap.Model.Key, snap.Model.UpstreamModel = "muse-video", "muse-video-2.0"
			snap.Channel.Key, snap.Channel.BaseURL, snap.Channel.PluginKey = "muse", "https://muse.example.com", "muse-video"
			snap.Plugin.Key = "muse-video"
			snap.Channel.Headers = map[string]string{"custom": "pool-only"}
			svc := NewGenerationTaskService(GenerationTaskDeps{Repo: repo, Registry: env.registry, Limits: defaultTaskLimits(), PaidMuseVideo: true})
			run := func(key string) *model.GenerationTask {
				req := validCreateReq()
				req.ModelID = "muse-video"
				if _, err := createSingle(t.Context(), svc, 1, key, req); err != nil {
					t.Fatal(err)
				}
				task, err := repo.FindByIdempotencyKey(t.Context(), 1, key)
				if err != nil {
					t.Fatal(err)
				}
				return task
			}
			first := run("one")
			if again := run("one"); again.ID != first.ID {
				t.Fatal("duplicate reservation")
			}
			var actual provider.Snapshot
			if err := json.Unmarshal(first.ConfigSnapshot, &actual); err != nil {
				t.Fatal(err)
			}
			if tc.paid {
				if actual.Channel.Key != "miiqo-video-paid" || first.Provider != actual.Channel.Key || actual.Channel.BaseURL != "https://video.example.com" || len(actual.Channel.Headers) != 0 {
					t.Fatal(actual.Channel)
				}
			} else if actual.Channel.Key != "muse" || first.Provider != "muse" {
				t.Fatal(actual.Channel)
			}
			if snap.Channel.Key != "muse" || first.Credits != 10 || run("two").Provider != "muse" {
				t.Fatal("reused paid credit or changed base snapshot")
			}
		})
	}
}
