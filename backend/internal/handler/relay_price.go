package handler

import (
	"context"

	"github.com/gin-gonic/gin"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/response"
)

type relayPriceService interface {
	Status(context.Context) (model.RelayPriceReport, error)
	Sync(context.Context, uint64) (model.RelayPriceReport, error)
}

// RelayPriceHandler 提供定价设置页的同步与上次报告查询。
type RelayPriceHandler struct{ svc relayPriceService }

// NewRelayPriceHandler 注册在现有管理员权限组下。
func NewRelayPriceHandler(svc relayPriceService) *RelayPriceHandler {
	return &RelayPriceHandler{svc: svc}
}

// Status 只读最近一次完成的任务。
func (h *RelayPriceHandler) Status(c *gin.Context) {
	v, err := h.svc.Status(c.Request.Context())
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, v)
}

// Sync 手动核价不接受客户端指定的价格、渠道或请求地址。
func (h *RelayPriceHandler) Sync(c *gin.Context) {
	if c.Request.ContentLength != 0 || c.Request.URL.RawQuery != "" {
		response.Fail(c, errcode.ErrInvalidParams)
		return
	}
	v, err := h.svc.Sync(c.Request.Context(), currentUserID(c))
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, v)
}
