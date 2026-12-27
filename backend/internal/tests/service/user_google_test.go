package service_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"video-canvas/internal/cache"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	. "video-canvas/internal/service"
)

type testGmail struct{ email string }

func (testGmail) ClientID() string { return "client.apps.googleusercontent.com" }
func (g testGmail) Verify(_ context.Context, credential, nonce string) (string, error) {
	if credential != "credential" || nonce != "once" {
		return "", errors.New("invalid")
	}
	return g.email, nil
}

func TestGoogleLogin(t *testing.T) {
	ctx := WithRegistrationHost(context.Background(), "app.example.com")
	now := time.Now()
	for _, tc := range []struct {
		name, email, credential, nonce, status string
		verified                               *time.Time
		code                                   int
	}{
		{"成功", "user@gmail.com", "credential", "once", model.UserStatusActive, &now, 0},
		{"未知邮箱", "missing@gmail.com", "credential", "once", model.UserStatusActive, &now, errcode.ErrInvalidCredential.Code},
		{"身份无效", "user@gmail.com", "wrong", "once", model.UserStatusActive, &now, errcode.ErrInvalidCredential.Code},
		{"不同请求", "user@gmail.com", "credential", "other", model.UserStatusActive, &now, errcode.ErrInvalidCredential.Code},
		{"未绑定邮箱", "user@gmail.com", "credential", "once", model.UserStatusActive, nil, errcode.ErrInvalidCredential.Code},
		{"停用", "user@gmail.com", "credential", "once", model.UserStatusDisabled, &now, errcode.ErrAccountDisabled.Code},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := newFakeUserRepo()
			repo.seed(model.User{Username: "artist", Email: "user@gmail.com", EmailVerifiedAt: tc.verified, Status: tc.status})
			svc, _, _, _ := newUserSvc(repo, func(d *UserDeps) {
				d.MiiqoHost = "app.example.com"
				d.LoginCodes = cache.NewLoginCodeStore(nil)
				d.Google = testGmail{tc.email}
			})
			cfg, err := svc.AuthConfig(ctx)
			if err != nil || cfg.GoogleClientID == "" {
				t.Fatal("米可入口应返回客户端 ID")
			}
			args := model.GoogleLoginReq{Credential: tc.credential, Nonce: tc.nonce}
			other := WithRegistrationHost(ctx, "studio.example.com")
			cfg, err = svc.AuthConfig(other)
			if err != nil || cfg.GoogleClientID != "" {
				t.Fatal("其他站点应保持自己的登录配置")
			}
			_, err = svc.LoginWithGoogle(other, args, ClientMeta{})
			wantErrCode(t, err, errcode.ErrInvalidCredential.Code)
			view, err := svc.LoginWithGoogle(ctx, args, ClientMeta{})
			if tc.code != 0 {
				wantErrCode(t, err, tc.code)
				return
			}
			if err != nil || view.Token == "" || len(repo.logs) != 1 || repo.logResults()[0] != "login/ok" {
				t.Fatal("登录结果异常", err)
			}
			_, err = svc.LoginWithGoogle(ctx, args, ClientMeta{})
			wantErrCode(t, err, errcode.ErrInvalidCredential.Code)
		})
	}
}
