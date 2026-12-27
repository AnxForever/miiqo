package handler_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/gin-gonic/gin"
	"gorm.io/datatypes"

	. "video-canvas/internal/handler"
	"video-canvas/internal/middleware"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/idcodec"
	"video-canvas/internal/service"
)

func TestCanvasImports(t *testing.T) {
	repo := &fakeCanvasRepo{items: map[uint64]*model.CanvasProject{}}
	records := &hConvRepo{records: map[uint64]*model.ConversationRecord{2: {BaseModel: model.BaseModel{ID: 2}, UserID: 1, Count: 1, TaskIDsJSON: datatypes.JSON(`[3]`), InputJSON: datatypes.JSON(`{}`), Prompt: "海浪", ModelKey: "waves"}}}
	list := func(context.Context, uint64, []uint64) ([]model.GenerationTask, error) {
		return []model.GenerationTask{{ID: 3, UserID: 1, Kind: "audio", Status: model.TaskSucceeded, ModelKey: "waves", OutputJSON: datatypes.JSON(`[{"asset_id":8,"url":"/waves","media_type":"audio"}]`)}}, nil
	}
	h := NewCanvasOpsHandler(service.NewCanvasProjectService(repo, service.WithCanvasImports(records.GetRecord, list)))
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set(middleware.CtxUserIDKey, uint(1)); c.Next() })
	r.POST("/canvas/imports", h.Import)
	r.POST("/canvas/:id/imports", h.Import)
	payload := fmt.Sprintf(`{"title":"清晨","record_id":%q,"items":[{"task_id":3}]}`, idcodec.Encode(2))
	for _, test := range []struct {
		route, body string
		status      int
	}{
		{"/canvas/imports", "{}", 400},
		{"/canvas/imports", payload, 200},
		{"/canvas/" + idcodec.Encode(9) + "/imports", payload, 404},
		{"/canvas/" + idcodec.Encode(1) + "/imports", payload, 200},
	} {
		code, resp := canvasCall(t, r, http.MethodPost, test.route, test.body)
		if code != test.status {
			t.Fatalf("%s: %d %v", test.route, code, resp)
		}
		if code == 200 && resp["data"].(map[string]any)["canvas_id"] != idcodec.Encode(1) {
			t.Fatalf("返回画布编号错误: %v", resp)
		}
	}
	if len(repo.items) != 1 || repo.items[1].Title != "清晨" || repo.items[1].Revision != 2 {
		t.Fatal("应该新建一张并追加一次")
	}
}
