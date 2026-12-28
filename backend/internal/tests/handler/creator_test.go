package handler_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/gin-gonic/gin"

	"video-canvas/internal/handler"
	"video-canvas/internal/middleware"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/idcodec"
	"video-canvas/internal/repository"
	"video-canvas/internal/service"
)

type creatorPages struct{ service.CreatorRepo }

func (creatorPages) Read(_ context.Context, user uint64, public bool) (*model.CreatorPage, []repository.CreatorEntry, error) {
	if user != 1 {
		return nil, nil, repository.ErrNotFound
	}
	return &model.CreatorPage{UserID: 1, Name: "海面", Public: true}, nil, nil
}
func TestCreatorPageEndpoints(t *testing.T) {
	r := gin.New()
	h := handler.NewCreatorHandler(service.NewCreatorService(creatorPages{}, nil))
	r.GET("/creators/:id", h.Public)
	r.PUT("/me/creator", func(c *gin.Context) { c.Set(middleware.CtxUserIDKey, uint(1)); c.Next() }, h.Save)
	for _, test := range []struct {
		method, url, body string
		want              int
	}{
		{"GET", "/creators/" + idcodec.Encode(1), "", http.StatusOK},
		{"GET", "/creators/" + idcodec.Encode(2), "", http.StatusNotFound},
		{"GET", "/creators/not-an-id", "", http.StatusBadRequest},
		{"PUT", "/me/creator", "{}", http.StatusBadRequest},
	} {
		code, _ := canvasCall(t, r, test.method, test.url, test.body)
		if code != test.want {
			t.Fatalf("%s 得到 %d", test.url, code)
		}
	}
}
