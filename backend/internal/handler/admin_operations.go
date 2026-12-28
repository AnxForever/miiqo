package handler

import (
	"github.com/gin-gonic/gin"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/response"
	"video-canvas/internal/service"
)

// AdminOperationsHandler 处理后台经营概览接口（/admin/operations）。
type AdminOperationsHandler struct {
	svc *service.AdminOperationsService
}

// NewAdminOperationsHandler 创建经营概览 handler。
func NewAdminOperationsHandler(svc *service.AdminOperationsService) *AdminOperationsHandler {
	return &AdminOperationsHandler{svc: svc}
}

// Overview 返回经营指标、日报和待处理数量（GET /admin/operations/overview）。
func (h *AdminOperationsHandler) Overview(c *gin.Context) {
	var req model.AdminOperationsReq
	if !BindQuery(c, &req) {
		return
	}
	if req.Days == 0 {
		req.Days = 7
	}
	v, err := h.svc.Overview(c.Request.Context(), req.Days)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, v)
}
