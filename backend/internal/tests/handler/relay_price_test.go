package handler_test

import (
	"context"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	. "video-canvas/internal/handler"
	"video-canvas/internal/middleware"
	"video-canvas/internal/model"
)

type relayTestSync struct {
	actor uint64
	err   error
}

func (f *relayTestSync) Status(context.Context) (model.RelayPriceReport, error) {
	return model.RelayPriceReport{Enabled: true}, f.err
}
func (f *relayTestSync) Sync(_ context.Context, actor uint64) (model.RelayPriceReport, error) {
	f.actor = actor
	return model.RelayPriceReport{Trigger: "manual"}, f.err
}

func TestAdminRelayPrices(t *testing.T) {
	for _, tc := range []struct {
		method, role, body string
		fail               bool
		want               int
	}{
		{"GET", "admin", "", false, 200}, {"GET", "user", "", false, 403},
		{"POST", "admin", "", false, 200}, {"POST", "super_admin", "", false, 200},
		{"POST", "user", "", false, 403}, {"POST", "admin", `{"unit":99}`, false, 400},
		{"POST", "admin", "", true, 500}, {"GET", "admin", "", true, 500},
	} {
		t.Run(tc.role+tc.method, func(t *testing.T) {
			fake := &relayTestSync{}
			if tc.fail {
				fake.err = errors.New("db down")
			}
			h := NewRelayPriceHandler(fake)
			r := gin.New()
			g := r.Group("/admin/settings", func(c *gin.Context) { c.Set(middleware.CtxUserIDKey, uint(7)); c.Next() }, middleware.RequireAdmin(func(context.Context, uint64) (string, error) { return tc.role, nil }))
			g.GET("/pricing/sync", h.Status)
			g.POST("/pricing/sync", h.Sync)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest(tc.method, "/admin/settings/pricing/sync", strings.NewReader(tc.body)))
			if w.Code != tc.want {
				t.Fatal(w.Code, w.Body.String())
			}
			if tc.method == "POST" && tc.want == 200 && (fake.actor != 7 || !strings.Contains(w.Body.String(), "manual")) {
				t.Fatal(fake.actor, w.Body.String())
			}
			if tc.want >= 400 && !tc.fail && fake.actor != 0 {
				t.Fatal("sync called despite rejection")
			}
		})
	}
}
