package handler

import (
	"github.com/gin-gonic/gin"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/response"
	"video-canvas/internal/service"
)

// UserHandler 处理注册、登录与注册配置。
type UserHandler struct {
	svc *service.UserService
}

// NewUserHandler 创建用户 handler。
func NewUserHandler(svc *service.UserService) *UserHandler {
	return &UserHandler{svc: svc}
}

// clientMeta 取请求方的 IP 与 User-Agent，供登录记录与发码限频使用。
func clientMeta(c *gin.Context) service.ClientMeta {
	return service.ClientMeta{IP: c.ClientIP(), UserAgent: c.GetHeader("User-Agent")}
}

// Config 返回登录页需要的注册配置（GET /auth/config）。
func (h *UserHandler) Config(c *gin.Context) {
	ctx := service.WithRegistrationHost(c.Request.Context(), c.Request.Host)
	cfg, err := h.svc.AuthConfig(ctx)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, cfg)
}

// SendRegisterCode 给邮箱发送注册验证码（POST /auth/register/code）。
func (h *UserHandler) SendRegisterCode(c *gin.Context) {
	var req model.SendRegisterCodeReq
	if !BindJSON(c, &req) {
		return
	}
	ctx := service.WithRegistrationHost(c.Request.Context(), c.Request.Host)
	if err := h.svc.SendRegisterCode(ctx, req.Email, c.ClientIP()); err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, nil)
}

// Register 用户注册，成功后直接登录并返回 token（POST /auth/register）。
func (h *UserHandler) Register(c *gin.Context) {
	var req model.RegisterUserReq
	if !BindJSON(c, &req) {
		return
	}
	ctx := service.WithRegistrationHost(c.Request.Context(), c.Request.Host)
	view, err := h.svc.Register(ctx, &req, clientMeta(c))
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, view)
}

// SendForgotPasswordCode 给邮箱发找回密码验证码（POST /auth/forgot-password/code）。
func (h *UserHandler) SendForgotPasswordCode(c *gin.Context) {
	var req model.SendForgotPasswordCodeReq
	if !BindJSON(c, &req) {
		return
	}
	if err := h.svc.SendForgotPasswordCode(c.Request.Context(), req.Email, clientMeta(c)); err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, nil)
}

// ResetPasswordByEmail 用邮箱验证码设置新密码（POST /auth/forgot-password/reset）。
func (h *UserHandler) ResetPasswordByEmail(c *gin.Context) {
	var req model.ResetPasswordByEmailReq
	if !BindJSON(c, &req) {
		return
	}
	if err := h.svc.ResetPasswordByEmail(c.Request.Context(), req.Email, req.Code, req.Password, clientMeta(c)); err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, nil)
}

// SendLoginCode 仅接受邮箱，是否存在该账号不影响响应。
func (h *UserHandler) SendLoginCode(c *gin.Context) {
	var req model.SendRegisterCodeReq
	if !BindJSON(c, &req) {
		return
	}
	if err := h.svc.SendLoginCode(c.Request.Context(), req.Email, clientMeta(c)); err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, nil)
}

// LoginByEmailCode 用一次性登录码换取普通网页会话。
func (h *UserHandler) LoginByEmailCode(c *gin.Context) {
	var req model.EmailLoginReq
	if !BindJSON(c, &req) {
		return
	}
	view, err := h.svc.LoginByEmailCode(c.Request.Context(), req.Email, req.Code, clientMeta(c))
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, view)
}

// SendEmailEntryCode 发送邮箱入口验证码，统一返回发码请求受理结果。
func (h *UserHandler) SendEmailEntryCode(c *gin.Context) {
	var req model.SendRegisterCodeReq
	if !BindJSON(c, &req) {
		return
	}
	ctx := service.WithRegistrationHost(c.Request.Context(), c.Request.Host)
	if err := h.svc.SendEmailEntryCode(ctx, req.Email, clientMeta(c)); err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, nil)
}

// VerifyEmailEntry 确认邮箱归属后才给出下一步。
func (h *UserHandler) VerifyEmailEntry(c *gin.Context) {
	var req model.EmailLoginReq
	if !BindJSON(c, &req) {
		return
	}
	ctx := service.WithRegistrationHost(c.Request.Context(), c.Request.Host)
	view, err := h.svc.VerifyEmailEntry(ctx, req.Email, req.Code, clientMeta(c))
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, view)
}

// LoginWithGoogle 使用已配置站点的 Google 按钮请求登录。
func (h *UserHandler) LoginWithGoogle(c *gin.Context) {
	var req model.GoogleLoginReq
	if !BindJSON(c, &req) {
		return
	}
	ctx := service.WithRegistrationHost(c.Request.Context(), c.Request.Host)
	view, err := h.svc.LoginWithGoogle(ctx, req, clientMeta(c))
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, view)
}

// Login 用户登录，返回 JWT token、过期时间与角色（POST /auth/login）。
func (h *UserHandler) Login(c *gin.Context) {
	var req model.LoginUserReq
	if !BindJSON(c, &req) {
		return
	}
	view, err := h.svc.Login(c.Request.Context(), req.Username, req.Password, clientMeta(c))
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, view)
}
