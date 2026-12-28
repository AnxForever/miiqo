package service_test

import (
	"context"
	"fmt"
	"sync"
	"testing"
	"time"

	"video-canvas/internal/cache"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/utils"
	. "video-canvas/internal/service"
)

func newLoginCodeSvc(repo *fakeUserRepo) (*UserService, *fakeMail) {
	svc, mail, _, _ := newUserSvc(repo, func(deps *UserDeps) {
		deps.LoginCodes = cache.NewLoginCodeStore(nil)
		deps.ResetCodes = cache.NewPasswordResetCodeStore(nil)
	})
	mail.enabled = true
	return svc, mail
}

func TestEmailLogin(t *testing.T) {
	ctx := context.Background()
	meta := ClientMeta{IP: "192.0.2.4"}
	now := time.Now()
	repo := newFakeUserRepo()
	user := repo.seed(model.User{Username: "sky", Email: "sky@example.com", EmailVerifiedAt: &now, TokenVersion: 4})
	svc, mail := newLoginCodeSvc(repo)
	cfg, err := svc.AuthConfig(ctx)
	if err != nil || !cfg.EmailLoginEnabled {
		t.Fatal("未返回登录方式", err)
	}
	for _, store := range []RegisterCodeStore{svc.Codes, svc.ResetCodes} {
		if err := store.Save(ctx, user.Email, "000000", time.Minute); err != nil {
			t.Fatal(err)
		}
	}
	_, err = svc.LoginByEmailCode(ctx, user.Email, "000000", meta)
	wantErrCode(t, err, errcode.ErrCodeInvalid.Code)
	if err := svc.SendLoginCode(ctx, " SKY@EXAMPLE.COM ", meta); err != nil {
		t.Fatal(err)
	}
	wantErrCode(t, svc.SendLoginCode(ctx, user.Email, meta), errcode.ErrTooManyReqs.Code)
	sent := mail.waitSent(t, 1)[0]
	if sent.to != user.Email || len(sent.code) != 6 {
		t.Fatal("邮件错误")
	}
	var wg sync.WaitGroup
	for range 3 {
		wg.Go(func() {
			view, err := svc.LoginByEmailCode(ctx, "Sky@EXAMPLE.com", sent.code, meta)
			if err != nil {
				if codeOf(err) != errcode.ErrCodeInvalid.Code {
					t.Error(err)
				}
				return
			}
			claims, err := utils.ParseToken(view.Token, testJWTSecret)
			if err != nil || claims.UserID != uint(user.ID) || claims.TokenVersion != 4 || view.Role != user.Role {
				t.Error("登录令牌不正确")
			}
		})
	}
	wg.Wait()
	if user.LastLoginAt == nil || len(repo.logs) != 1 || repo.logResults()[0] != "login/ok" || repo.logs[0].IP != meta.IP {
		t.Fatal("应只登录一次")
	}
}

func TestEmailLoginRestrictions(t *testing.T) {
	ctx := context.Background()
	now := time.Now()
	meta := ClientMeta{IP: "192.0.2.7"}
	for _, tc := range []struct {
		name   string
		change func(*model.User)
		code   int
	}{
		{"发码后停用", func(u *model.User) { u.Status = model.UserStatusDisabled }, errcode.ErrAccountDisabled.Code},
		{"已重置密码", func(u *model.User) { u.TokenVersion++ }, errcode.ErrCodeInvalid.Code},
		{"取消验证", func(u *model.User) { u.EmailVerifiedAt = nil }, errcode.ErrCodeInvalid.Code},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := newFakeUserRepo()
			user := repo.seed(model.User{Username: "user", Email: "sky@example.com", EmailVerifiedAt: &now})
			svc, mail := newLoginCodeSvc(repo)
			if err := svc.SendLoginCode(ctx, user.Email, meta); err != nil {
				t.Fatal(err)
			}
			sent := mail.waitSent(t, 1)[0]
			tc.change(user)
			_, err := svc.LoginByEmailCode(ctx, user.Email, sent.code, meta)
			wantErrCode(t, err, tc.code)
		})
	}
	repo := newFakeUserRepo()
	repo.seed(model.User{Email: "unverified@example.com"})
	svc, mail := newLoginCodeSvc(repo)
	mail.enabled = false
	wantErrCode(t, svc.SendLoginCode(ctx, "x@example.com", meta), errcode.ErrSMTPNotConfigured.Code)
	_, err := svc.LoginByEmailCode(ctx, "x@example.com", "111111", meta)
	wantErrCode(t, err, errcode.ErrSMTPNotConfigured.Code)
	mail.enabled = true
	for i := range 20 {
		if err := svc.SendLoginCode(ctx, fmt.Sprintf("missing%d@example.com", i), meta); err != nil {
			t.Fatal(err)
		}
	}
	wantErrCode(t, svc.SendLoginCode(ctx, "x@example.com", meta), errcode.ErrTooManyReqs.Code)
	for i := range 11 {
		_, err := svc.LoginByEmailCode(ctx, "unverified@example.com", "111111", meta)
		if i < 10 {
			wantErrCode(t, err, errcode.ErrCodeInvalid.Code)
		} else {
			wantErrCode(t, err, errcode.ErrTooManyReqs.Code)
		}
	}
	if mail.lastCode() != "" {
		t.Fatal("未知账号不应收到登录码")
	}
}

func TestEmailLoginAttempts(t *testing.T) {
	ctx := context.Background()
	now := time.Now()
	repo := newFakeUserRepo()
	user := repo.seed(model.User{Email: "verified@example.com", EmailVerifiedAt: &now})
	svc, mail := newLoginCodeSvc(repo)
	if err := svc.SendLoginCode(ctx, user.Email, ClientMeta{}); err != nil {
		t.Fatal(err)
	}
	sent := mail.waitSent(t, 1)[0]
	wrong := "123456"
	if wrong == sent.code {
		wrong = "654321"
	}
	for range 5 {
		_, err := svc.LoginByEmailCode(ctx, user.Email, wrong, ClientMeta{})
		wantErrCode(t, err, errcode.ErrCodeInvalid.Code)
	}
	_, err := svc.LoginByEmailCode(ctx, user.Email, sent.code, ClientMeta{})
	wantErrCode(t, err, errcode.ErrCodeInvalid.Code)
}
