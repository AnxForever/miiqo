package service_test

import (
	"context"
	"testing"
	"time"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	. "video-canvas/internal/service"
)

func TestEmailEntry(t *testing.T) {
	const email = "artist@gmail.com"
	const host = "miiqo.test"
	ctx := WithRegistrationHost(context.Background(), host)
	meta := ClientMeta{IP: "192.0.2.14"}
	now := time.Now()
	repo := newFakeUserRepo()
	repo.seed(model.User{Username: "root", Role: model.RoleSuperAdmin})
	svc, mail := newLoginCodeSvc(repo)
	svc.MiiqoHost = host

	cfg, err := svc.AuthConfig(ctx)
	if err != nil || !cfg.EmailEntryEnabled {
		t.Fatal("米可应启用邮箱入口", err)
	}
	if err := svc.SendEmailEntryCode(ctx, email, meta); err != nil {
		t.Fatal(err)
	}
	code := mail.waitSent(t, 1)[0].code
	wantErrCode(t, svc.SendEmailEntryCode(ctx, email, meta), errcode.ErrTooManyReqs.Code)
	_, err = svc.LoginByEmailCode(ctx, email, code, meta)
	wantErrCode(t, err, errcode.ErrCodeInvalid.Code)
	res, err := svc.VerifyEmailEntry(ctx, "ARTIST@GMAIL.com", code, meta)
	if err != nil || res.Session != nil || res.RegistrationTicket == "" || len(repo.users) != 1 {
		t.Fatal("验证新邮箱只能获得临时凭据", err)
	}
	_, err = svc.VerifyEmailEntry(ctx, email, code, meta)
	wantErrCode(t, err, errcode.ErrCodeInvalid.Code)

	req := model.RegisterUserReq{Email: email, Username: "artist", Password: "Miiqo-user-5678", RegistrationTicket: res.RegistrationTicket}
	other := WithRegistrationHost(ctx, "other.test")
	otherCfg, err := svc.AuthConfig(other)
	if err != nil || otherCfg.EmailEntryEnabled {
		t.Fatal("共享服务的其他站点应沿用原登录入口")
	}
	_, err = svc.Register(other, &req, meta)
	wantErrCode(t, err, errcode.ErrCodeInvalid.Code)
	req.Email = "another@gmail.com"
	_, err = svc.Register(ctx, &req, meta)
	wantErrCode(t, err, errcode.ErrCodeInvalid.Code)
	req.Email = "artist@outside.test"
	if _, err = svc.Register(ctx, &req, meta); err == nil {
		t.Fatal("注册必须重新校验域名")
	}
	req.Email = email
	svc.Policy.(*fakePolicy).enabled = false
	_, err = svc.Register(ctx, &req, meta)
	wantErrCode(t, err, errcode.ErrRegisterClosed.Code)
	svc.Policy.(*fakePolicy).enabled = true
	req.Password = "12345678"
	if _, err := svc.Register(ctx, &req, meta); err == nil {
		t.Fatal("弱密码必须拒绝")
	}
	req.Password = "Miiqo-user-5678"
	view, err := svc.Register(ctx, &req, meta)
	if err != nil || view.Token == "" || view.Role != model.RoleUser || len(repo.users) != 2 || repo.users[1].EmailVerifiedAt == nil {
		t.Fatal("注册未完成", err)
	}
	_, err = svc.Register(ctx, &req, meta)
	wantErrCode(t, err, errcode.ErrCodeInvalid.Code)
	if len(repo.users) != 2 || len(repo.credits) != 1 {
		t.Fatal("单次验证不得重复建号或发放初始额度")
	}

	existing := repo.seed(model.User{Username: "existing", Email: "old@example.org", EmailVerifiedAt: &now, TokenVersion: 7})
	svc.Policy.(*fakePolicy).enabled = false
	if err = svc.SendEmailEntryCode(ctx, existing.Email, meta); err != nil {
		t.Fatal(err)
	}
	existingCode := mail.waitSent(t, 2)[1].code
	loggedIn, err := svc.VerifyEmailEntry(ctx, existing.Email, existingCode, meta)
	if err != nil || loggedIn.Session == nil || loggedIn.Session.Token == "" || loggedIn.RegistrationTicket != "" {
		t.Fatal("老用户不受新用户邮箱限制", err)
	}
	_, err = svc.VerifyEmailEntry(ctx, existing.Email, existingCode, meta)
	wantErrCode(t, err, errcode.ErrCodeInvalid.Code)
}

func TestEmailEntryPolicy(t *testing.T) {
	ctx := WithRegistrationHost(context.Background(), "miiqo.test")
	meta := ClientMeta{}
	repo := newFakeUserRepo()
	svc, mail := newLoginCodeSvc(repo)
	svc.MiiqoHost = "miiqo.test"
	cfg, err := svc.AuthConfig(ctx)
	if err != nil || cfg.EmailEntryEnabled {
		t.Fatal("首个账号应走原注册路径")
	}
	if err := svc.SendEmailEntryCode(ctx, "creator@gmail.com", meta); err == nil {
		t.Fatal("首个账号禁止快捷建号")
	}
	repo.seed(model.User{Username: "root"})
	if err := svc.SendEmailEntryCode(ctx, "new@gmail.com", meta); err != nil {
		t.Fatal(err)
	}
	code := mail.waitSent(t, 1)[0].code
	svc.Policy.(*fakePolicy).enabled = false
	if _, err := svc.VerifyEmailEntry(ctx, "new@gmail.com", code, meta); err == nil {
		t.Fatal("关闭注册后不得发注册凭据")
	}
	mail.enabled = false
	if _, err := svc.VerifyEmailEntry(ctx, "new@gmail.com", code, meta); err == nil {
		t.Fatal("停用邮件服务后登录码不可用")
	}
}
