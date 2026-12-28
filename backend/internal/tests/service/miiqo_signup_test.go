package service_test

import (
	"context"
	"testing"
	"time"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	. "video-canvas/internal/service"
)

type personalSignupPolicy struct{ *fakePolicy }

func (p personalSignupPolicy) RegisterSettings(context.Context) (*model.RegisterSettingsView, error) {
	return &model.RegisterSettingsView{RegisterEnabled: true, MiiqoGmailOnly: new(false)}, nil
}

func TestPersonalSignupDomains(t *testing.T) {
	for _, host := range []string{"miiqo.cn", "studio.example.com", "localhost"} {
		t.Run(host, func(t *testing.T) {
			ctx := WithRegistrationHost(t.Context(), host)
			repo := newFakeUserRepo()
			repo.seed(model.User{Username: "root", Email: "root@company.test"})
			svc, mail, policy, codes := newUserSvc(repo, func(d *UserDeps) { d.MiiqoHost = "miiqo.cn" })
			svc.Policy = personalSignupPolicy{policy}
			mail.enabled = true
			cfg, err := svc.AuthConfig(ctx)
			if err != nil || len(cfg.RegisterEmailDomains) != 6 || cfg.RegisterEmailDomain != "" {
				t.Fatal(cfg, err)
			}
			for _, email := range []string{"x@domain.test", "x@temp.test", "x@sub.qq.com", "x@qq.com.fake", "x@163.com.", "x@fakegmail.com", "x@outlook.com@126.com", "x+1@gmail.com"} {
				wantErrCode(t, svc.SendRegisterCode(ctx, email, regMeta.IP), errcode.ErrInvalidParams.Code)
				if err := codes.Save(ctx, email, "482019", time.Minute); err != nil {
					t.Fatal(err)
				}
				_, err = svc.Register(ctx, regReq("other", email, "482019"), regMeta)
				wantErrCode(t, err, errcode.ErrInvalidParams.Code)
			}
			if len(mail.sent) > 0 || len(repo.users) != 1 {
				t.Fatal("未允许的地址不应发信或建号")
			}
			for _, domain := range []string{"QQ.COM", "163.com", "126.com", "gmail.com", "outlook.com", "hotmail.com"} {
				if err := svc.SendRegisterCode(ctx, "person@"+domain, regMeta.IP); err != nil {
					t.Fatal(domain, err)
				}
			}
			if len(mail.sent) != 6 {
				t.Fatal(len(mail.sent))
			}
		})
	}
}
func TestPersonalSignupLoginExisting(t *testing.T) {
	ctx := WithRegistrationHost(t.Context(), "miiqo.cn")
	now := time.Now()
	repo := newFakeUserRepo()
	repo.seed(model.User{Username: "original", Email: "old@company.test", EmailVerifiedAt: &now})
	svc, mail := newLoginCodeSvc(repo)
	svc.MiiqoHost = "miiqo.cn"
	svc.Policy = personalSignupPolicy{svc.Policy.(*fakePolicy)}
	if err := svc.SendEmailEntryCode(ctx, "old@company.test", regMeta); err != nil {
		t.Fatal(err)
	}
	code := mail.waitSent(t, 1)[0].code
	result, err := svc.VerifyEmailEntry(ctx, "old@company.test", code, regMeta)
	if err != nil || result.Session == nil || result.RegistrationTicket != "" {
		t.Fatal(result, err)
	}
	if err := svc.SendEmailEntryCode(ctx, "new@qq.com", regMeta); err != nil {
		t.Fatal(err)
	}
	code = mail.waitSent(t, 2)[1].code
	result, err = svc.VerifyEmailEntry(ctx, "new@qq.com", code, regMeta)
	if err != nil || result.RegistrationTicket == "" || result.Session != nil {
		t.Fatal(result, err)
	}
}
