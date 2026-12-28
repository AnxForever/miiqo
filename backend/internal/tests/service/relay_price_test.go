package service_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/repository"
	. "video-canvas/internal/service"
)

type priceSyncStore struct {
	last    string
	changes []repository.SaveModelInput
	failure error
}

func (s *priceSyncStore) LastRelaySync(context.Context) (string, error) { return s.last, nil }
func (s *priceSyncStore) ApplyRelayPrices(_ context.Context, previous, report string, _ uint64, changes []repository.SaveModelInput) error {
	if previous != s.last {
		return repository.ErrRevisionConflict
	}
	if s.failure != nil {
		return s.failure
	}
	s.changes = changes
	s.last = report
	return nil
}

type priceFeed map[string]model.RelayRate

func (f priceFeed) Fetch(context.Context) map[string]model.RelayRate { return f }

func TestRelaySyncOnlyUpdatesMatchingEnabledModels(t *testing.T) {
	ai, repo, _ := aicNewSvc()
	aicSeedChannel(t, ai, repo, "muse", true)
	aicSeedChannel(t, ai, repo, "stepfun", true)
	body := strings.Replace(string(aicModelBody("muse-video", "muse", "")), "kling-v2", "muse-video-2.0", 1)
	body = strings.Replace(body, `"ops":["t2v"]`, `"ops":["t2v"],"params":{"duration":{"type":"number","label":"时长","open":true,"min":4,"max":30,"step":1,"default":5}}`, 1)
	body = strings.Replace(body, `"billing":"per_call","unit":5,"cost":{"on":true,"unit":2}`, `"billing":"per_second","per_second":4`, 1)
	for key, raw := range map[string][]byte{"muse-video": []byte(body), "step-5": aicAgentBody("step-5", "stepfun"), "hidden": aicAgentBody("hidden", "stepfun")} {
		if _, err := aicSave(ai, "", true, raw); err != nil {
			t.Fatal(err)
		}
		if key != "hidden" {
			if err := ai.SetModelEnabled(t.Context(), key, true, 7); err != nil {
				t.Fatal(err)
			}
		}
	}
	store := &priceSyncStore{}
	rates := priceFeed{"muse-video-2.0": {Amount: 6, Status: "quoted", Source: "video.example.com"}, "step-5": {Amount: 9, Status: "quoted"}}
	report, err := NewRelayPriceService(ai, store, rates).Sync(t.Context(), 0)
	if err != nil || len(report.Items) != 2 || len(store.changes) != 1 {
		t.Fatal(report, err)
	}
	if change := store.changes[0]; change.CreatedBy != 0 || change.Pointer.Key != "muse-video" || !strings.Contains(string(change.Body), `"per_second":6`) {
		t.Fatal(change)
	}
	for _, item := range report.Items {
		if item.Key == "step-5" && (item.Status != "manual" || item.Input != 3 || item.Output != 15) {
			t.Fatal(item)
		}
	}
}

func TestRelayPriceSync(t *testing.T) {
	ai, repo, _ := aicNewSvc()
	meta := strings.Replace(string(adminMetaJSON("kling", "1.0.0")), `"video"`, `"image"`, 1)
	adminSeedVersion(t, repo, []byte(meta), model.PluginSourceUploaded, true)
	aicSeedChannel(t, ai, repo, "relay-image", true)
	body := aicWithKind(string(aicModelBody("gpt-image-2", "relay-image", "")), "image")
	body = strings.Replace(body, "kling-v2", "gpt-image-2", 1)
	if _, err := aicSave(ai, "", true, []byte(body)); err != nil {
		t.Fatal(err)
	}
	if err := ai.SetModelEnabled(t.Context(), "gpt-image-2", true, 7); err != nil {
		t.Fatal(err)
	}
	store := &priceSyncStore{}
	rates := priceFeed{"gpt-image-2": {Amount: 2, Status: "quoted", Source: "image.example.com"}}
	syncer := NewRelayPriceService(ai, store, rates)
	report, err := syncer.Sync(t.Context(), 7)
	if err != nil || len(report.Items) != 1 || report.Items[0].Status != "updated" || report.Items[0].Before != 5 || report.Items[0].Amount != 2 {
		t.Fatalf("%+v %v", report, err)
	}
	if len(store.changes) != 1 {
		t.Fatal(store.changes)
	}
	change := store.changes[0]
	if change.Audit.ActorID != 7 || change.BaseSHA256 == "" || !strings.Contains(string(change.Body), `"cost":{"on":true,"unit":2}`) {
		t.Fatal("missing audit, conflict guard or original cost")
	}
	last, err := syncer.Status(t.Context())
	if err != nil || last.CheckedAt == nil || last.Trigger != "manual" {
		t.Fatal(last, err)
	}
	store.failure = errors.New("db down")
	if _, err := syncer.Sync(t.Context(), 0); err == nil {
		t.Fatal("failed write reported success")
	}
	store.failure = nil
	rates["gpt-image-2"] = model.RelayRate{Status: "missing"}
	report, err = syncer.Sync(t.Context(), 0)
	if err != nil || report.Items[0].Status != "missing" || len(store.changes) != 0 || report.Trigger != "auto" {
		t.Fatal(report, err)
	}
	rates["gpt-image-2"] = model.RelayRate{Amount: 5, Status: "quoted"}
	report, err = syncer.Sync(t.Context(), 7)
	if err != nil || report.Items[0].Status != "unchanged" || len(store.changes) != 0 {
		t.Fatal(report, err)
	}
}
func TestRelaySyncDisabledAndStop(t *testing.T) {
	var off *RelayPriceService
	_, err := off.Sync(t.Context(), 7)
	aicWantCode(t, err, errcode.ErrForbidden.Code)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	ai, _, _ := aicNewSvc()
	done := make(chan struct{})
	go func() { defer close(done); NewRelayPriceService(ai, &priceSyncStore{}, priceFeed{}).Run(ctx) }()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("did not stop")
	}
}
