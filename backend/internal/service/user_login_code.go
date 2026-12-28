package service

import (
	"context"
	"crypto/rand"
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
	return s.startEmailCode(ctx, normalizeEmail(email), meta, "")
}

func (s *UserService) startEmailCode(ctx context.Context, email string, meta ClientMeta, signupKey string) error {
	if err := s.checkCodeDelivery(ctx, s.LoginCodes, email, meta); err != nil {
		return err
	}
	// 2. 邮件发送独立限时，避免请求返回后中断发送。
	go s.sendLoginMail(context.WithoutCancel(ctx), email, signupKey)
	return nil
}

func (s *UserService) sendLoginMail(ctx context.Context, email, signupKey string) {
	ctx, cancel := context.WithTimeout(ctx, accountMailTimeout)
	defer cancel()
	user, err := s.Repo.GetByEmail(ctx, email)
	key := signupKey
	switch {
	case errors.Is(err, repository.ErrNotFound):
		if key == "" {
			return
		}
		// 换点号或别名不能再领注册凭据；响应与其他不存在的账号一致。
		if exists, checkErr := s.Repo.EmailExists(ctx, email); checkErr != nil || exists {
			return
		}
	case err != nil:
		logger.Warn("登录发码查询失败")
		return
	case user.EmailVerifiedAt == nil || user.Status != model.UserStatusActive:
		return
	default:
		key = loginCodeKey(user)
	}
	code, err := newRegisterCode()
	if err != nil {
		logger.Warn("生成登录验证码失败", zap.Error(err))
		return
	}
	if err := s.LoginCodes.Save(ctx, key, code, accountCodeTTL); err != nil {
		logger.Warn("保存登录验证码失败")
		return
	}
	send := s.Mail.SendLoginCode
	if key == signupKey {
		send = s.Mail.SendVerifyCode
	}
	if err := send(ctx, email, code); err != nil {
		logger.Warn("发送邮箱验证码失败")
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
	user, err := s.consumeEmailCode(ctx, normalizeEmail(email), code, "")
	if err != nil {
		return nil, err
	}
	return s.completeLogin(ctx, user, meta)
}

// consumeEmailCode 返回 nil,nil 仅表示验证了允许注册的新邮箱。
func (s *UserService) consumeEmailCode(ctx context.Context, email, code, signupKey string) (*model.User, error) {
	if err := codeLocked(ctx, s.LoginCodes, email); err != nil {
		return nil, err
	}
	// 2. 按账号当前版本查码。未知和未验证邮箱同样经过校验与失败计数。
	user, err := s.Repo.GetByEmail(ctx, email)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return nil, err
	}
	key := "missing:" + email
	if errors.Is(err, repository.ErrNotFound) && signupKey != "" {
		key = signupKey
	} else if user != nil && user.EmailVerifiedAt != nil {
		key = loginCodeKey(user)
	}
	ok, err := s.LoginCodes.Check(ctx, key, code, accountCodeAttempts)
	if err != nil {
		return nil, err
	}
	if !ok || (key != signupKey && (user == nil || user.EmailVerifiedAt == nil)) {
		recordCodeFailure(ctx, s.LoginCodes, email)
		return nil, errcode.ErrCodeInvalid
	}
	return user, nil
}

func (s *UserService) emailEntryEnabled(ctx context.Context, st registerState) bool {
	return st.verifyRequired && s.LoginCodes != nil && (s.MiiqoHost == "" || ctx.Value(registrationHostKey{}) == s.MiiqoHost)
}

func entryTicketKey(ctx context.Context, email string) string {
	host, _ := ctx.Value(registrationHostKey{}).(string)
	return "verified:" + host + ":" + email
}

// signupChallenge 仅对当前入口允许新建的账号提供注册码。既有账号仍按原有邮箱和令牌版本校验。
func (s *UserService) signupChallenge(ctx context.Context, email string) (string, error) {
	st, err := s.loadRegisterState(ctx)
	if err != nil {
		return "", err
	}
	if !s.emailEntryEnabled(ctx, st) {
		return "", errcode.ErrSMTPNotConfigured
	}
	if !st.open || st.checkEmail(email) != nil {
		return "", nil
	}
	return "signup:" + entryTicketKey(ctx, email), nil
}

// SendEmailEntryCode 在注册和登录入口共享发码限频及冷却。后台查询账号，响应不披露是否已注册。
func (s *UserService) SendEmailEntryCode(ctx context.Context, email string, meta ClientMeta) error {
	email = normalizeEmail(email)
	signup, err := s.signupChallenge(ctx, email)
	if err != nil {
		return err
	}
	return s.startEmailCode(ctx, email, meta, signup)
}

// VerifyEmailEntry 登录已验证的存量账号，新邮箱只签发一次性注册凭据，等待用户确认创建。
func (s *UserService) VerifyEmailEntry(ctx context.Context, email, code string, meta ClientMeta) (*model.EmailEntryView, error) {
	// 1. 验证时重新检查当前站点的注册规则，登录码与新邮箱验证码不能互用。
	email = normalizeEmail(email)
	signup, err := s.signupChallenge(ctx, email)
	if err != nil {
		return nil, err
	}
	user, err := s.consumeEmailCode(ctx, email, code, signup)
	if err != nil {
		return nil, err
	}
	// 2. 只有既有账号才可直接领取会话，沿用停用检查与登录记录。
	if user != nil {
		session, err := s.completeLogin(ctx, user, meta)
		if err != nil {
			return nil, err
		}
		return &model.EmailEntryView{Session: session}, nil
	}
	// 3. 临时凭据独立于邮件验证码，随注册消费，不进入用户表。
	ticket := rand.Text()
	if err := s.LoginCodes.Save(ctx, entryTicketKey(ctx, email), ticket, accountCodeTTL); err != nil {
		return nil, err
	}
	return &model.EmailEntryView{RegistrationTicket: ticket}, nil
}
