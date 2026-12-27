package handler_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	. "video-canvas/internal/handler"

	"github.com/gin-gonic/gin"

	"video-canvas/internal/middleware"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/provider"
	"video-canvas/internal/provider/modelcfg"
	"video-canvas/internal/router"
)

type listOnlyRegistry struct {
	provider.Registry
	models []provider.ModelInfo
}

func (r listOnlyRegistry) ListModels(context.Context, string) ([]provider.ModelInfo, error) {
	return r.models, nil
}

type fakeModelFilingSupport struct {
	supported map[string]bool
	asked     []string
	user      uint64
}

func (f *fakeModelFilingSupport) FilingSupportedModels(_ context.Context, userID uint64, keys []string) map[string]bool {
	f.user = userID
	f.asked = keys
	return f.supported
}

func listModelsWith(t *testing.T, h *AIModelHandler) []map[string]any {
	t.Helper()
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set(middleware.CtxUserIDKey, uint(7)); c.Next() })
	r.GET("/api/v1/models", h.List)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/models", nil))
	var resp struct {
		Data []map[string]any `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil || w.Code != http.StatusOK {
		t.Fatalf("status=%d err=%v body=%s", w.Code, err, w.Body.String())
	}
	return resp.Data
}

func TestAIModelHandlerListMarksFilingSupport(t *testing.T) {
	reg := listOnlyRegistry{models: []provider.ModelInfo{
		{Key: "seedance", Kind: "video", Label: "Seedance", Tags: []string{}},
		{Key: "kling", Kind: "video", Label: "可灵", Tags: []string{}},
		{Key: "draw", Kind: "image", Label: "画图", Tags: []string{}},
	}}
	support := &fakeModelFilingSupport{supported: map[string]bool{"seedance": true}}
	list := listModelsWith(t, NewAIModelHandler(reg).WithFilingSupport(support))

	if len(list) != 3 {
		t.Fatalf("模型数 = %d", len(list))
	}
	if list[0]["supports_filing"] != true {
		t.Fatalf("支持备案的视频模型应带 supports_filing=true：%v", list[0])
	}
	for _, m := range list[1:] {
		if _, ok := m["supports_filing"]; ok {
			t.Fatalf("不支持的模型不应带 supports_filing：%v", m)
		}
	}
	if strings.Join(support.asked, ",") != "seedance,kling" || support.user != 7 {
		t.Fatalf("只应按当前用户询问视频模型：asked=%v user=%d", support.asked, support.user)
	}
}

func TestAIModelHandlerListWithoutFilingSupportKeepsPublicFields(t *testing.T) {
	reg := listOnlyRegistry{models: []provider.ModelInfo{{Key: "seedance", Kind: "video", Tags: []string{}}}}
	list := listModelsWith(t, NewAIModelHandler(reg))
	if _, ok := list[0]["supports_filing"]; ok || len(list[0]) != 8 {
		t.Fatalf("没接备案服务时不应多出字段：%v", list[0])
	}
}

func TestPreviewPrices(t *testing.T) {
	reg := listOnlyRegistry{models: []provider.ModelInfo{
		{Key: "private-key", Kind: "video", Pricing: modelcfg.Pricing{Billing: "per_second", PerSecond: 4, Cost: &modelcfg.Cost{On: true, PerSecond: 1}}},
		{Kind: "image", Pricing: modelcfg.Pricing{Billing: "per_call", Unit: 2}},
		{Kind: "image", Pricing: modelcfg.Pricing{Billing: "per_call", Unit: 8}},
		{Kind: "agent", Pricing: modelcfg.Pricing{Billing: "token"}},
	}}
	r := gin.New()
	r.GET("/preview-prices", NewAIModelHandler(reg).PreviewPrices)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/preview-prices", nil))
	var env struct{ Data map[string]modelcfg.Pricing }
	if err := json.Unmarshal(w.Body.Bytes(), &env); err != nil || w.Code != 200 || len(env.Data) != 2 || env.Data["image"].Unit != 2 || env.Data["video"].PerSecond != 4 || env.Data["video"].Cost != nil || strings.Contains(w.Body.String(), "private-key") {
		t.Fatal(w.Body.String())
	}
}

type previewRegistry struct {
	provider.Registry
	list []provider.ModelInfo
	err  error
}

func (r previewRegistry) ListModels(_ context.Context, _ string) ([]provider.ModelInfo, error) {
	return r.list, r.err
}

func TestPreviewModels(t *testing.T) {
	gin.SetMode(gin.TestMode)
	fee := &modelcfg.Cost{On: true, Unit: 1}
	reg := previewRegistry{list: []provider.ModelInfo{
		{Key: "secret-agent", Kind: "agent"},
		{Key: "media", Kind: "image", Label: "Image One", Vendor: "openai",
			Capabilities: modelcfg.Capabilities{System: "private instruction", Ops: []string{"t2i"}},
			Pricing:      modelcfg.Pricing{Billing: "per_call", Unit: 3, Cost: fee, Tiers: []modelcfg.Tier{{On: true, Unit: 5, Cost: fee}}}},
		{Key: "clip", Kind: "video"},
	}}
	filing := &fakeModelFilingSupport{}
	for _, tc := range []struct {
		query   string
		status  int
		code    int
		failure bool
	}{
		{"image", 200, 0, false}, {"audio", 200, 0, false}, {"video", 200, 0, false},
		{"", 400, 10001, false}, {"text", 400, 10001, false}, {"agent", 400, 10001, false},
		{"image", 403, 10004, true},
	} {
		t.Run(tc.query, func(t *testing.T) {
			r := gin.New()
			fake := reg
			if tc.failure {
				fake.err = errcode.ErrForbidden
			}
			r.GET("/preview-models", NewAIModelHandler(fake).WithFilingSupport(filing).PreviewModels)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/preview-models?kind="+tc.query, nil))
			var env struct {
				Code int
				Data []provider.ModelInfo
			}
			if err := json.Unmarshal(w.Body.Bytes(), &env); err != nil || w.Code != tc.status || env.Code != tc.code {
				t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
			}
			if tc.status != 200 {
				return
			}
			if w.Header().Get("Cache-Control") != "no-store" || len(filing.asked) != 0 {
				t.Fatal("公开清单不应访问用户备案")
			}
			if tc.query == "audio" {
				if env.Data == nil || len(env.Data) != 0 {
					t.Fatal("音频空列表必须为 []")
				}
			} else if len(env.Data) != 1 || env.Data[0].Kind != tc.query {
				t.Fatal(w.Body.String())
			}
			if tc.query == "image" && (env.Data[0].Vendor != "openai" || env.Data[0].Pricing.Unit != 3 || len(env.Data[0].Capabilities.Ops) != 1) {
				t.Fatal(w.Body.String())
			}
			for _, bad := range []string{"secret-agent", "private instruction", "\"cost\"", "supports_filing"} {
				if strings.Contains(w.Body.String(), bad) {
					t.Fatal(w.Body.String())
				}
			}
		})
	}
}

func TestGuestComposerRoutes(t *testing.T) {
	media := listOnlyRegistry{models: []provider.ModelInfo{{Kind: "image", Key: "m1", Label: "Demo"}}}
	engine := router.New("test", "", router.Handlers{AIModel: NewAIModelHandler(media)})
	for _, tc := range []struct {
		method, path string
		status       int
	}{
		{"GET", "/api/v1/preview-models?kind=image", 200},
		{"GET", "/api/v1/models?kind=image", 401},
		{"GET", "/api/v1/credits", 401},
		{"POST", "/api/v1/assets", 401},
		{"POST", "/api/v1/generation-tasks", 401},
		{"POST", "/api/v1/conversations/new/records", 401},
	} {
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, httptest.NewRequest(tc.method, tc.path, nil))
		if w.Code != tc.status {
			t.Errorf("%s %s: %d, %s", tc.method, tc.path, w.Code, w.Body.String())
		}
	}
}
