package service

import (
	"context"
	"errors"
	"fmt"

	"go.uber.org/zap"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/logger"
	"video-canvas/internal/repository"
)

// loginCodeKey 将验证码绑定到发码时的账号和令牌版本。改密、换绑后旧码失效。
func loginCodeKey(user *model.User) string {
	return fmt.Sprintf("%d:%d:%s", user.ID, user.TokenVersion, user.Email)
}

// SendLoginCode 在响应后查找账号并发送登录码，未知、未验证及停用账号收到相同的接口响应。
func (s *UserService) SendLoginCode(ctx context.Context, email string, meta ClientMeta) error {
	// 1. 在后台任务启动前限频，避免并发请求重复发信。
	email = normalizeEmail(email)
	if err := s.checkCodeDelivery(ctx, s.LoginCodes, email, meta); err != nil {
		return err
	}
	// 2. 邮件发送独立限时，避免请求返回后中断发送。
	go s.sendLoginMail(context.WithoutCancel(ctx), email)
	return nil
}

func (s *UserService) sendLoginMail(ctx context.Context, email string) {
	ctx, cancel := context.WithTimeout(ctx, accountMailTimeout)
	defer cancel()
	user, err := s.Repo.GetByEmail(ctx, email)
	if err != nil {
		if !errors.Is(err, repository.ErrNotFound) {
			logger.Warn("登录发码查询失败")
		}
		return
	}
	if user.EmailVerifiedAt == nil || user.Status != model.UserStatusActive {
		return
	}
	code, err := newRegisterCode()
	if err != nil {
		logger.Warn("生成登录验证码失败", zap.Error(err))
		return
	}
	if err := s.LoginCodes.Save(ctx, loginCodeKey(user), code, accountCodeTTL); err != nil {
		logger.Warn("保存登录验证码失败")
		return
	}
	if err := s.Mail.SendLoginCode(ctx, email, code); err != nil {
		logger.Warn("发送登录验证码失败", zap.Uint64("user_id", user.ID))
	}
}

// LoginByEmailCode 校验独立的登录码。验证码只可消费一次，已验证邮箱登录沿用密码登录的会话规则。
func (s *UserService) LoginByEmailCode(ctx context.Context, email, code string, meta ClientMeta) (*model.LoginView, error) {
	// 1. 管理员关闭邮件服务后，已发出的登录码也停止使用。
	enabled, err := s.Mail.Enabled(ctx)
	if err != nil {
		return nil, err
	}
	if !enabled || s.LoginCodes == nil {
		return nil, errcode.ErrSMTPNotConfigured
	}
	email = normalizeEmail(email)
	if err := codeLocked(ctx, s.LoginCodes, email); err != nil {
		return nil, err
	}
	// 2. 按账号当前版本查码。未知和未验证邮箱同样经过校验与失败计数。
	user, err := s.Repo.GetByEmail(ctx, email)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return nil, err
	}
	key := "missing:" + email
	if user != nil && user.EmailVerifiedAt != nil {
		key = loginCodeKey(user)
	}
	ok, err := s.LoginCodes.Check(ctx, key, code, accountCodeAttempts)
	if err != nil {
		return nil, err
	}
	if !ok || user == nil || user.EmailVerifiedAt == nil {
		recordCodeFailure(ctx, s.LoginCodes, email)
		return nil, errcode.ErrCodeInvalid
	}
	// 3. 验证通过后再判断停用状态。
	return s.completeLogin(ctx, user, meta)
}
