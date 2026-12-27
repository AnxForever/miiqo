package handler

import (
	"context"

	"github.com/gin-gonic/gin"

	"video-canvas/internal/pkg/response"
	"video-canvas/internal/provider"
	"video-canvas/internal/service"
)

// ModelFilingSupport 判断哪些视频模型生成时会走备案引用。
type ModelFilingSupport interface {
	FilingSupportedModels(ctx context.Context, userID uint64, keys []string) map[string]bool
}

// AIModelHandler 面向画布的模型清单接口。
type AIModelHandler struct {
	registry provider.Registry
	filing   ModelFilingSupport
}

// modelView 在公开字段之外补一个只对视频模型有意义的 supports_filing，不支持时省略。
type modelView struct {
	provider.ModelInfo
	SupportsFiling bool `json:"supports_filing,omitempty"`
}

// WithFilingSupport 接入备案判断；不接时清单只有公开字段。
func (h *AIModelHandler) WithFilingSupport(filing ModelFilingSupport) *AIModelHandler {
	h.filing = filing
	return h
}

func NewAIModelHandler(registry provider.Registry) *AIModelHandler {
	return &AIModelHandler{registry: registry}
}

// listModelsQuery 是 GET /models 的查询参数。
type listModelsQuery struct {
	Kind string `form:"kind" binding:"omitempty,oneof=video image audio text agent" label:"种类"`
}

// List 返回已发布且上架的模型清单（可按 kind 过滤）。
// 只返回 provider.ModelInfo 的公开字段（key / kind / label / hint / vendor / tags / capabilities / pricing），
// 不含 params / mapping / provider / 凭证等内部配置——这是它的类型保证，不依赖手工过滤。
func (h *AIModelHandler) List(c *gin.Context) {
	var q listModelsQuery
	if !BindQuery(c, &q) {
		return
	}
	models, err := h.registry.ListModels(c.Request.Context(), q.Kind)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, h.withFiling(c, models))
}

// withFiling 给支持备案的视频模型打上 supports_filing，供图片节点判断「未备案」是否相关。
func (h *AIModelHandler) withFiling(c *gin.Context, models []provider.ModelInfo) []modelView {
	views := make([]modelView, len(models))
	var videos []string
	for i, m := range models {
		views[i].ModelInfo = m
		if m.Kind == "video" {
			videos = append(videos, m.Key)
		}
	}
	if h.filing == nil || len(videos) == 0 {
		return views
	}
	supported := h.filing.FilingSupportedModels(c.Request.Context(), currentUserID(c), videos)
	for i := range views {
		views[i].SupportsFiling = supported[views[i].Key]
	}
	return views
}

// PreviewPrices 返回未登录首屏的默认公开报价，按最新发布配置计算。
func (h *AIModelHandler) PreviewPrices(c *gin.Context) {
	prices, err := service.GuestPrices(c.Request.Context(), h.registry)
	if err != nil {
		response.Fail(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	response.OK(c, prices)
}

type previewModelsQuery struct {
	Kind string `form:"kind" binding:"required,oneof=image video audio" label:"种类"`
}

// PreviewModels 只提供创作输入框的公开选项。备案信息仍由登录后的模型接口单独查询。
func (h *AIModelHandler) PreviewModels(c *gin.Context) {
	var q previewModelsQuery
	if !BindQuery(c, &q) {
		return
	}
	list, err := service.ComposerModels(c.Request.Context(), h.registry, q.Kind)
	if err != nil {
		response.Fail(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	response.OK(c, list)
}
