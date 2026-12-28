package service

import (
	"context"
	"errors"
	"time"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/repository"
)

// GoogleIdentity 只返回已通过 Google 凭证校验的 Gmail 地址。
type GoogleIdentity interface {
	ClientID() string
	Verify(ctx context.Context, credential, nonce string) (string, error)
}

// googleClientID 在共用后端时只向米可入口提供登录方式。
func (s *UserService) googleClientID(ctx context.Context) string {
	if s.Google == nil || s.LoginCodes == nil {
		return ""
	}
	if s.MiiqoHost != "" && ctx.Value(registrationHostKey{}) != s.MiiqoHost {
		return ""
	}
	return s.Google.ClientID()
}

// LoginWithGoogle 通过一次性 Google 身份凭据登录已验证 Gmail 的既有账号。
func (s *UserService) LoginWithGoogle(ctx context.Context, req model.GoogleLoginReq, meta ClientMeta) (*model.LoginView, error) {
	// 1. 仅在配置的站点启用，限制公钥查询和验证请求频率。
	invalid := errcode.ErrInvalidCredential.WithText("errors.auth.googleLogin", "请使用已在 Miiqo 验证过的 Gmail 登录，或选择其他登录方式", nil)
	if s.googleClientID(ctx) == "" {
		return nil, invalid
	}
	allowed, err := s.LoginCodes.Allow(ctx, "google:ip:"+meta.IP, 30, time.Minute)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, errcode.ErrTooManyReqs
	}
	// 2. 只使用受信任凭据中的邮箱。同一请求只能兑换一次，锁覆盖凭据允许的签发时间窗口。
	email, err := s.Google.Verify(ctx, req.Credential, req.Nonce)
	if err != nil {
		return nil, invalid
	}
	once, err := s.LoginCodes.TryLock(ctx, "google:nonce:"+req.Nonce, 10*time.Minute)
	if err != nil {
		return nil, err
	}
	if !once {
		return nil, invalid
	}
	// 3. 用户必须在米可独立验证过这个邮箱。注册开关和首个管理员规则仍由注册流程处理。
	user, err := s.Repo.GetByEmail(ctx, email)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, invalid
	}
	if err != nil {
		return nil, err
	}
	if user.EmailVerifiedAt == nil {
		return nil, invalid
	}
	return s.completeLogin(ctx, user, meta)
}
