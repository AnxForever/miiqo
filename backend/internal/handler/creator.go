package handler

import (
	"github.com/gin-gonic/gin"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/idcodec"
	"video-canvas/internal/pkg/response"
	"video-canvas/internal/service"
)

type CreatorHandler struct{ svc *service.CreatorService }

func NewCreatorHandler(s *service.CreatorService) *CreatorHandler { return &CreatorHandler{svc: s} }

func creatorResponse(c *gin.Context, value any, err error) {
	c.Header("Cache-Control", "private, no-store")
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, value)
}

func (h *CreatorHandler) Mine(c *gin.Context) {
	page, err := h.svc.Mine(c.Request.Context(), currentUserID(c))
	creatorResponse(c, page, err)
}
func (h *CreatorHandler) Save(c *gin.Context) {
	var draft model.CreatorDraft
	if !BindJSON(c, &draft) {
		return
	}
	page, err := h.svc.Save(c.Request.Context(), currentUserID(c), draft)
	creatorResponse(c, page, err)
}
func (h *CreatorHandler) Public(c *gin.Context) {
	user, ok := CanvasPathID(c)
	if !ok {
		return
	}
	page, err := h.svc.Public(c.Request.Context(), user)
	creatorResponse(c, page, err)
}
func creatorWorkIDs(c *gin.Context) (uint64, uint64, bool) {
	user, ok := CanvasPathID(c)
	if !ok {
		return 0, 0, false
	}
	id, valid := idcodec.Decode(c.Param("work"))
	if !valid {
		response.Fail(c, errcode.ErrInvalidParams)
	}
	return user, id, valid
}
func (h *CreatorHandler) Media(c *gin.Context) {
	user, id, ok := creatorWorkIDs(c)
	if !ok {
		return
	}
	file, err := h.svc.Media(c.Request.Context(), user, id)
	serveCanvasMedia(c, file, err)
}
func (h *CreatorHandler) Avatar(c *gin.Context) {
	user, ok := CanvasPathID(c)
	if !ok {
		return
	}
	file, err := h.svc.Avatar(c.Request.Context(), user)
	serveCanvasMedia(c, file, err)
}
func (h *CreatorHandler) Featured(c *gin.Context) {
	works, err := h.svc.Featured(c.Request.Context())
	creatorResponse(c, works, err)
}
func (h *CreatorHandler) SetFeatured(c *gin.Context) {
	user, id, ok := creatorWorkIDs(c)
	if !ok {
		return
	}
	var req struct {
		Featured *bool `json:"featured" binding:"required" label:"精选"`
	}
	if !BindJSON(c, &req) {
		return
	}
	err := h.svc.SetFeatured(c.Request.Context(), user, id, *req.Featured)
	creatorResponse(c, nil, err)
}
